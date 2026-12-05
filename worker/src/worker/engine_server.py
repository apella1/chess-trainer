"""
The engine service (ADR 0037 §1): `python -m worker.engine_server`.

A stdlib HTTP server on the internal Compose network (no host port) with a pool of Stockfish
processes. It answers play-out moves with chess facts (worker.playout) and stores nothing, so it
needs no database. Endpoints:

  GET  /health          200 {"status": "ok", "engines": n} while the pool is up
  POST /playout/move    {startFen, moves: [uci], move: uci} -> worker.playout.play's facts
  POST /line            {startFen?, moves: [san|uci], checkColor?} -> worker.lines.line's facts (ADR 0038)
  POST /practice/move   {startFen, moves: [uci], move: uci|null, level, threat} -> worker.practice.play's
                        facts (ADR 0039)
"""

import json
import logging
import queue
import signal
import sys
import threading
import urllib.request
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from worker import lines, playout, practice
from worker.config import settings
from worker.engine import EngineWrapper

log = logging.getLogger(__name__)

# Requests larger than this are refused (a play-out request is a few kilobytes).
MAX_BODY_BYTES = 64 * 1024
# A request waits at most this long for a free engine before answering 503.
POOL_WAIT_SECONDS = 10


class EnginePool:
    """A fixed set of started engines; each request borrows one."""

    def __init__(self, engines: list[Any]):
        self._free: queue.Queue = queue.Queue()
        self.size = len(engines)
        self.name = engines[0].name if engines else "unknown"
        for e in engines:
            self._free.put(e)

    @contextmanager
    def borrow(self, timeout: float = POOL_WAIT_SECONDS):
        engine = self._free.get(timeout=timeout)
        try:
            yield engine
        finally:
            self._free.put(engine)


def handle_move(pool: EnginePool, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """The answer to POST /playout/move: (status, JSON body)."""
    start_fen = body.get("startFen")
    moves = body.get("moves", [])
    move = body.get("move")
    if not isinstance(start_fen, str) or not isinstance(move, str) or not isinstance(moves, list):
        return 400, {"error": "startFen and move are strings, moves a list"}
    if not all(isinstance(m, str) for m in moves):
        return 400, {"error": "moves are UCI strings"}
    try:
        with pool.borrow() as engine:
            return 200, playout.play(engine, start_fen, moves, move, settings.playout_depth, settings.playout_movetime_ms)
    except playout.PlayoutError as e:
        return 400, {"error": str(e)}
    except queue.Empty:
        return 503, {"error": "all engines are busy"}


def handle_line(pool: EnginePool, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """The answer to POST /line: (status, JSON body)."""
    start_fen = body.get("startFen")
    moves = body.get("moves", [])
    check_color = body.get("checkColor")
    if start_fen is not None and not isinstance(start_fen, str):
        return 400, {"error": "startFen is a string"}
    if not isinstance(moves, list) or not all(isinstance(m, str) for m in moves):
        return 400, {"error": "moves are strings"}
    if check_color is not None and not isinstance(check_color, str):
        return 400, {"error": "checkColor is white or black"}
    try:
        if check_color is None:
            return 200, lines.line(None, start_fen, moves, None, settings.check_depth, settings.check_movetime_ms)
        with pool.borrow() as engine:
            return 200, lines.line(engine, start_fen, moves, check_color, settings.check_depth, settings.check_movetime_ms)
    except lines.LineError as e:
        return 400, {"error": str(e)}
    except queue.Empty:
        return 503, {"error": "all engines are busy"}


def handle_practice(pool: EnginePool, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """The answer to POST /practice/move: (status, JSON body)."""
    start_fen = body.get("startFen")
    moves = body.get("moves", [])
    move = body.get("move")
    level = body.get("level")
    want_threat = body.get("threat", False)
    if not isinstance(start_fen, str) or not isinstance(moves, list) or not all(isinstance(m, str) for m in moves):
        return 400, {"error": "startFen is a string, moves a list of UCI strings"}
    if move is not None and not isinstance(move, str):
        return 400, {"error": "move is a UCI string or null"}
    if not isinstance(level, int) or isinstance(level, bool) or not isinstance(want_threat, bool):
        return 400, {"error": "level is an integer, threat a boolean"}
    try:
        with pool.borrow() as engine:
            return 200, practice.play(
                engine, start_fen, moves, move, level, want_threat,
                settings.practice_depth, settings.practice_movetime_ms,
                settings.threat_depth, settings.threat_movetime_ms,
                maia_move=practice.installed_maia(),
            )
    except playout.PlayoutError as e:
        return 400, {"error": str(e)}
    except queue.Empty:
        return 503, {"error": "all engines are busy"}


ROUTES = {"/playout/move": handle_move, "/line": handle_line, "/practice/move": handle_practice}


def make_handler(pool: EnginePool):
    class Handler(BaseHTTPRequestHandler):
        def _send(self, status: int, payload: dict[str, Any]) -> None:
            data = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):  # noqa: N802 (stdlib naming)
            if self.path == "/health":
                self._send(200, {"status": "ok", "engines": pool.size, "engine": pool.name})
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self):  # noqa: N802
            route = ROUTES.get(self.path)
            if route is None:
                self._send(404, {"error": "not found"})
                return
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_BODY_BYTES:
                self._send(400, {"error": "a JSON body of at most 64 KiB is required"})
                return
            try:
                body = json.loads(self.rfile.read(length))
            except json.JSONDecodeError:
                self._send(400, {"error": "the body is not JSON"})
                return
            if not isinstance(body, dict):
                self._send(400, {"error": "the body is not a JSON object"})
                return
            status, payload = route(pool, body)
            self._send(status, payload)

        def log_message(self, format, *args):  # noqa: A002 (stdlib signature)
            log.debug("%s - %s", self.address_string(), format % args)

    return Handler


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    engines = []
    for _ in range(max(1, settings.engine_pool_size)):
        e = EngineWrapper()
        e.start()
        engines.append(e)
    pool = EnginePool(engines)
    server = ThreadingHTTPServer(("0.0.0.0", settings.engine_port), make_handler(pool))  # noqa: S104 (internal network only)

    def stop(*_):
        log.info("Stopping the engine service")
        # shutdown() waits for serve_forever() to return, so it cannot run on the serving thread.
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    log.info("Engine service on :%d with %d x %s", settings.engine_port, pool.size, pool.name)
    try:
        server.serve_forever()
    finally:
        for e in engines:
            e.stop()
    return 0


def health() -> int:
    """Container healthcheck (`python -m worker.engine_server health`): 0 while /health answers."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{settings.engine_port}/health", timeout=3) as r:  # noqa: S310
            return 0 if r.status == 200 else 1
    except OSError:
        return 1


if __name__ == "__main__":
    sys.exit(health() if sys.argv[1:] == ["health"] else main())
