"""
Regenerate worker/src/worker/data/openings.json from the Lichess chess-openings dataset (CC0-1.0),
pinned to one commit so the opening book only changes on purpose (ADR 0019).

Run inside the worker test image, which has python-chess:
    scripts/update_openings.sh
A changed book changes which moves are `book`: bump classify.CLASSIFIER_VERSION with it.
"""

import io
import json
import sys
import urllib.request
from pathlib import Path

import chess.pgn

REPO = "lichess-org/chess-openings"
COMMIT = "48a8c0e733facfdc9a3723fe882e51ec28014074"
FILES = ("a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv")
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "worker/src/worker/data/openings.json")


def fetch(name: str) -> str:
    url = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/{name}"
    with urllib.request.urlopen(url, timeout=30) as resp:  # noqa: S310 (fixed https URL)
        return resp.read().decode("utf-8")


def to_uci(pgn_moves: str) -> list[str]:
    game = chess.pgn.read_game(io.StringIO(pgn_moves))
    if game is None or game.errors:
        raise ValueError(f"unparseable line: {pgn_moves!r}")
    return [m.uci() for m in game.mainline_moves()]


def main() -> None:
    openings = []
    for name in FILES:
        rows = fetch(name).splitlines()
        header = rows[0].split("\t")
        if header[:3] != ["eco", "name", "pgn"]:
            raise SystemExit(f"{name}: unexpected header {header}")
        for row in rows[1:]:
            eco, opening, pgn = row.split("\t")[:3]
            openings.append({"eco": eco, "name": opening, "moves": to_uci(pgn)})
    data = {
        "source": f"https://github.com/{REPO}",
        "commit": COMMIT,
        "license": "CC0-1.0",
        "openings": openings,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {len(openings)} openings to {OUT}")


if __name__ == "__main__":
    main()
