"""
ADR 0018: re-derivation from stored evals. Pure tests: db functions are monkeypatched.
The database side (new rows, history kept) is in test_db.py::TestRederivation.
"""

import pytest

from worker import db, derive
from worker.classify import CLASSIFIER_VERSION
from worker.winprob import centipawns_to_win_pct

# A quiet king-and-pawn ending: no ECO book move, nothing tactical.
FEN = "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1"
FEN_BLACK = "8/8/4k3/8/8/3K4/4P3/8 b - - 1 1"
LOSS_12_CP = next(c for c in range(0, 5000) if 50.0 - centipawns_to_win_pct(-c) >= 12.0)


def _ply(ply, color, uci="e3d3", fen_before=FEN, fen_after=FEN_BLACK, after=-LOSS_12_CP):
    return {
        "move_id": f"m{ply}", "ply": ply, "color": color, "uci": uci,
        "fen_before": fen_before, "fen_after": fen_after, "clock_ms_remaining": None,
        "eval_before_cp": 0, "eval_after_cp": after, "mate_before": None, "mate_after": None,
        "best_uci": "e3f3", "best_eval_cp": 0, "second_best_eval_cp": -10, "pv_json": [{"moves": ["e3f3"]}],
    }


def _source(user_rating, player_band=None, version="5", user_color="white"):
    return {
        "id": "run-old", "engine_name": "Stockfish 17.1", "engine_version": "17.1", "depth": 14,
        "multipv": 3, "classifier_version": version, "user_id": "u1", "user_color": user_color,
        "user_rating": user_rating, "time_control": "600", "player_rating_band": player_band,
        "plies": [_ply(21, "white"), _ply(22, "black", uci="e6d6", fen_before=FEN_BLACK, fen_after=FEN)],
    }


@pytest.fixture
def written(monkeypatch):
    out: dict = {}

    def write(game_id, source_run_id, run, evals, mistakes):
        out.update(game_id=game_id, source=source_run_id, run=run, evals=evals, mistakes=mistakes)
        return "run-new"

    monkeypatch.setattr(db, "write_derived_run", write)
    return out


def test_low_rated_game_is_rejudged_at_its_band(monkeypatch, written):
    monkeypatch.setattr(db, "fetch_rederive_source", lambda gid: _source(user_rating=500))

    assert derive.rederive_game("g1") == "run-new"

    assert written["source"] == "run-old"
    assert written["run"] == {
        "engine_name": "Stockfish 17.1", "engine_version": "17.1", "depth": 14, "multipv": 3,
        "classifier_version": CLASSIFIER_VERSION, "rating_band": 0,
    }
    assert [e["classification"] for e in written["evals"]] == ["inaccuracy", "inaccuracy"]
    assert written["evals"][0]["pv_json"] == [{"moves": ["e3f3"]}]  # engine data copied as stored
    # Only the user's (white's) move becomes a mistake row.
    assert [(m["eval_key"], m["kind"], m["user_id"]) for m in written["mistakes"]] == [("m21", "mistake", "u1")]


def test_standard_band_keeps_the_mistake(monkeypatch, written):
    monkeypatch.setattr(db, "fetch_rederive_source", lambda gid: _source(user_rating=1700))
    derive.rederive_game("g1")
    assert written["run"]["rating_band"] == 1600
    assert written["evals"][0]["classification"] == "mistake"


def test_without_a_game_rating_the_players_cached_band_is_used(monkeypatch, written):
    monkeypatch.setattr(db, "fetch_rederive_source", lambda gid: _source(user_rating=None, player_band=950))
    derive.rederive_game("g1")
    assert written["run"]["rating_band"] == 800


def test_unknown_colour_records_no_mistakes(monkeypatch, written):
    monkeypatch.setattr(db, "fetch_rederive_source", lambda gid: _source(user_rating=500, user_color=None))
    derive.rederive_game("g1")
    assert written["mistakes"] == [] and len(written["evals"]) == 2


@pytest.mark.parametrize("source", [None, _source(500, version=CLASSIFIER_VERSION)])
def test_nothing_to_do_writes_nothing(monkeypatch, written, source):
    monkeypatch.setattr(db, "fetch_rederive_source", lambda gid: source)
    assert derive.rederive_game("g1") is None
    assert written == {}


def test_a_failing_game_is_skipped_and_the_rest_continue(monkeypatch):
    seen: dict = {}

    def fetch(version, limit, exclude):
        seen["exclude"] = exclude
        return ["bad", "good"]

    monkeypatch.setattr(db, "fetch_games_to_rederive", fetch)

    def rederive(gid):
        if gid == "bad":
            raise RuntimeError("corrupt row")
        return "run-new"

    monkeypatch.setattr(derive, "rederive_game", rederive)
    skip = {"older-bad"}

    assert derive.rederive_batch(10, skip) == (2, 1)
    assert seen["exclude"] == ["older-bad"]
    assert skip == {"older-bad", "bad"}


def test_a_schema_error_is_raised_not_skipped(monkeypatch):
    """Live upgrade 2026-11-30: the worker started before Flyway applied V16, and every game was
    skipped. A missing column must make the caller retry the batch, not skip each game."""
    import psycopg

    monkeypatch.setattr(db, "fetch_games_to_rederive", lambda version, limit, exclude: ["g1", "g2"])

    def rederive(gid):
        raise psycopg.errors.UndefinedColumn('column "rating_band" of relation "analysis_runs" does not exist')

    monkeypatch.setattr(derive, "rederive_game", rederive)
    skip: set[str] = set()

    with pytest.raises(psycopg.errors.UndefinedColumn):
        derive.rederive_batch(10, skip)
    assert skip == set()
