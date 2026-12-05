"""
Stockfish UCI wrapper using python-chess.

Provides a simple interface to run engine analysis on board positions.
One engine process is started on worker startup and reused for all analyses.
"""

import logging
import re
from typing import Any

import chess
import chess.engine

from worker.config import settings

log = logging.getLogger(__name__)


def version_from_name(name: str) -> str:
    """The numeric version in a UCI engine name ("Stockfish 17.1" -> "17.1"), or ""."""
    match = re.search(r"\b(\d+(?:\.\d+)*)$", name.strip())
    return match.group(1) if match else ""


class EngineWrapper:
    """
    Wraps a single Stockfish process for the lifetime of the worker.

    Usage:
        engine = EngineWrapper()
        engine.start()
        result = engine.analyse(board, depth=14, multipv=3)
        engine.stop()
    """

    def __init__(self, path: str = settings.stockfish_path):
        self.path = path
        self._engine: chess.engine.SimpleEngine | None = None
        self.name: str = "unknown"
        self.version: str | None = None

    def start(self) -> None:
        """Start the engine process and read its identification."""
        log.info("Starting Stockfish at %s", self.path)
        self._engine = chess.engine.SimpleEngine.popen_uci(self.path)

        # Read engine name and version from the UCI id response
        info = self._engine.id
        self.name = info.get("name", "unknown")
        # The UCI id has no version field; it is part of the name. ("author" is not a version.)
        self.version = version_from_name(self.name)
        log.info("Engine: %s (%s)", self.name, self.version)

    def stop(self) -> None:
        """Shut down the engine process."""
        if self._engine is not None:
            self._engine.quit()
            self._engine = None
            log.info("Engine stopped")

    def analyse(
        self,
        board: chess.Board,
        depth: int = settings.analysis_depth,
        multipv: int = settings.analysis_multipv,
        game: object | None = None,
    ) -> list[dict[str, Any]]:
        """
        Analyse a position and return multi-PV results.

        Returns a list of dicts, one per PV line, sorted by best first.
        Each dict contains:
            - 'score': PovScore (relative = from side-to-move's perspective)
            - 'pv': list of Move objects (principal variation)
            - 'depth': search depth reached

        If multipv=1, returns a list with one element.

        `game` identifies the game being analyzed. When it differs from the previous call,
        python-chess sends `ucinewgame`, so the engine starts clean and results do not depend on
        the previous game (F25).
        """
        if self._engine is None:
            raise RuntimeError("Engine not started")

        limit = chess.engine.Limit(depth=depth)
        infos = self._engine.analyse(
            board,
            limit,
            multipv=multipv,
            game=game,
        )

        # python-chess returns a list of info dicts when multipv > 1
        if isinstance(infos, dict):
            infos = [infos]

        return infos

    def reply(self, board: chess.Board, depth: int, movetime_ms: int) -> dict[str, Any]:
        """
        The engine's choice in [board] for a play-out (ADR 0037): one line, searched to [depth]
        or for [movetime_ms], whichever ends first. Each call is its own game (no hash carried
        over between players' positions).
        """
        if self._engine is None:
            raise RuntimeError("Engine not started")
        limit = chess.engine.Limit(depth=depth, time=movetime_ms / 1000)
        info = self._engine.analyse(board, limit, multipv=1, game=object())
        return info[0] if isinstance(info, list) else info

    def candidates(self, board: chess.Board, multipv: int, depth: int, movetime_ms: int) -> list[dict[str, Any]]:
        """The engine's [multipv] best lines in [board] (to [depth] or for [movetime_ms]), as its own game."""
        if self._engine is None:
            raise RuntimeError("Engine not started")
        limit = chess.engine.Limit(depth=depth, time=movetime_ms / 1000)
        infos = self._engine.analyse(board, limit, multipv=multipv, game=object())
        return infos if isinstance(infos, list) else [infos]

    def limited_move(self, board: chess.Board, elo: int, movetime_ms: int) -> chess.Move:
        """
        A move at limited strength (ADR 0039 §2): `UCI_LimitStrength` with `UCI_Elo` for this command
        only. python-chess sends the configured values again before the engine's next command
        (verified with python-chess 1.11.2), so every later request on a pooled engine runs at full
        strength.
        """
        if self._engine is None:
            raise RuntimeError("Engine not started")
        result = self._engine.play(
            board,
            chess.engine.Limit(time=movetime_ms / 1000),
            game=object(),
            options={"UCI_LimitStrength": True, "UCI_Elo": elo},
        )
        if result.move is None:
            raise RuntimeError("the engine returned no move")
        return result.move

    @property
    def is_running(self) -> bool:
        return self._engine is not None and self._engine.transport.is_active
