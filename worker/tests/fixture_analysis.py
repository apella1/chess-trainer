"""
Run the real analysis pipeline (real Stockfish, no database) on a fixture PGN, and read or write
the expected output in fixtures/expected/ (testing_strategy.md "Fixtures").

The db module is replaced by an in-memory recorder, so analysis.analyze_game runs unchanged:
classification, mistake kind, and mistake type all come from production code.

Regenerate the expected files (after a deliberate engine or classifier change) with
scripts/update_fixtures.sh, then review the diff before committing.
"""

import argparse
import json
import os
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from unittest.mock import patch

from worker import analysis, db, reclassify
from worker.classify import CLASSIFIER_VERSION
from worker.config import settings
from worker.engine import EngineWrapper

FIXTURE_DEPTH = 5
FIXTURE_MULTIPV = 3

# Which side the user played in each fixture (decides whose moves become mistakes).
FIXTURE_USER_COLOR = {
    "simple_game": "white",
    "clock_game": "black",
    "opening_only": "white",
    "middlegame_errors": "black",
    # A12: White recaptures with the wrong piece (12.Bxe2?, dropping the f4 bishop). The position
    # before it passes the puzzle filters, so a fresh stack gets a real puzzle from fixture data.
    "missed_recapture": "white",
}


def fixtures_dir() -> Path:
    """fixtures/ at the repo root, or FIXTURES_DIR (set when tests run in the worker container)."""
    env = os.environ.get("FIXTURES_DIR")
    return Path(env) if env else Path(__file__).resolve().parents[2] / "fixtures"


@contextmanager
def _in_memory_db(pgn_text: str, user_color: str):
    """Replace every db call analyze_game makes with an in-memory recorder."""
    rec: dict[str, Any] = {"moves": {}, "evals": {}, "mistakes": []}

    def insert_move(**kw):
        rec["moves"][kw["ply"]] = kw
        return f"move-{kw['ply']}"

    def insert_move_eval(**kw):
        rec["evals"][kw["move_id"]] = kw

    fakes = {
        "get_game_user_id": lambda gid: "user-1",
        "get_game_pgn": lambda gid: pgn_text,
        "get_game_metadata": lambda gid: {"user_color": user_color},
        "get_current_run": lambda gid: None,
        "fail_unfinished_runs": lambda gid: 0,
        "create_analysis_run": lambda **kw: "run-1",
        "update_game_analysis_status": lambda gid, status: None,
        "insert_move": insert_move,
        "insert_move_eval": insert_move_eval,
        "get_move_eval_id": lambda run_id, move_id: f"eval-{move_id}",
        "insert_mistake": lambda **kw: rec["mistakes"].append(kw),
        "complete_analysis_run": lambda run_id, gid: None,
        "fail_analysis_run": lambda run_id, gid, **kw: None,
        "enqueue_job": lambda uid, gid, kind: None,
    }
    with (
        patch.multiple(db, **fakes),
        patch.object(reclassify, "reclassify_game", lambda gid, run_id: None),
        patch.object(settings, "analysis_depth", FIXTURE_DEPTH),
        patch.object(settings, "analysis_multipv", FIXTURE_MULTIPV),
    ):
        yield rec


def analyze_fixture(name: str, engine: EngineWrapper | None = None) -> dict[str, Any]:
    """
    Analyze fixtures/pgn/<name>.pgn and return the comparable result. Uses a fresh Stockfish
    process unless `engine` is given; test_analysis.py passes a shared one to prove that results
    do not depend on the previous game (F25).
    """
    pgn_text = (fixtures_dir() / "pgn" / f"{name}.pgn").read_text()
    user_color = FIXTURE_USER_COLOR[name]
    own = engine is None
    if own:
        engine = EngineWrapper()
        engine.start()
    try:
        with _in_memory_db(pgn_text, user_color) as rec:
            analysis.analyze_game({"game_id": f"fixture-{name}"}, engine)
    finally:
        if own:
            engine.stop()

    moves = []
    for ply in sorted(rec["moves"]):
        evaluation = rec["evals"][f"move-{ply}"]
        moves.append({
            "ply": ply,
            "san": rec["moves"][ply]["san"],
            "classification": evaluation["classification"],
        })
    mistakes = [
        {"ply": int(m["move_eval_id"].removeprefix("eval-move-")), "kind": m["kind"], "type": m["mistake_type"]}
        for m in rec["mistakes"]
    ]
    return {
        "engine": engine.name,
        "engine_depth": FIXTURE_DEPTH,
        "engine_multipv": FIXTURE_MULTIPV,
        "classifier_version": CLASSIFIER_VERSION,
        "user_color": user_color,
        "moves": moves,
        "mistakes": mistakes,
    }


def expected_path(name: str) -> Path:
    return fixtures_dir() / "expected" / f"{name}.json"


def main() -> None:
    parser = argparse.ArgumentParser(description="Regenerate fixtures/expected/*.json")
    parser.add_argument("--write", action="store_true", help="write the files (default: print)")
    args = parser.parse_args()

    for name in FIXTURE_USER_COLOR:
        result = analyze_fixture(name)
        text = json.dumps(result, indent=2) + "\n"
        if args.write:
            expected_path(name).write_text(text)
            print(f"wrote {expected_path(name)}")
        else:
            print(f"== {name}\n{text}")


if __name__ == "__main__":
    main()
