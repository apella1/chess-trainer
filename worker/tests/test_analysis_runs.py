"""
F9/F20: analysis history is versioned and kept.
- Every analysis adds a run tagged with CLASSIFIER_VERSION; nothing is deleted.
- A failed analysis marks the run and the game failed.
- A game whose current run already has the same settings is skipped.
ADR 0021: first-pass jobs run at FIRST_PASS_DEPTH, never replace a finished analysis, and a
re-analysis keeps the game 'done'.

Pure tests: db functions are monkeypatched; no database, no engine, no network.
"""

import chess.engine
import pytest

from worker import analysis, db, reclassify
from worker.classify import CLASSIFIER_VERSION
from worker.config import settings

PGN = '[Event "t"]\n[White "me"]\n[Black "opp"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *\n'


class _Engine:
    name = "FakeFish"
    version = "1"

    def __init__(self, fail_on_call: int | None = None):
        self.calls = 0
        self.fail_on_call = fail_on_call
        self.depths: set[int] = set()

    def analyse(self, board, depth, multipv, game=None):
        self.calls += 1
        self.depths.add(depth)
        if self.fail_on_call is not None and self.calls == self.fail_on_call:
            raise chess.engine.EngineTerminatedError("engine died")
        return [{"score": chess.engine.PovScore(chess.engine.Cp(20), board.turn), "pv": []}]


@pytest.fixture
def calls(monkeypatch):
    log: dict[str, list] = {k: [] for k in ("create", "complete", "fail", "enqueue", "status", "requeue")}
    current: dict = {"run": None}
    monkeypatch.setattr(db, "get_game_user_id", lambda gid: "user-1")
    monkeypatch.setattr(db, "get_game_pgn", lambda gid: PGN)
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: {"user_color": "white"})
    monkeypatch.setattr(db, "get_current_run", lambda gid: current["run"])
    monkeypatch.setattr(db, "fail_unfinished_runs", lambda gid: 0)
    monkeypatch.setattr(db, "create_analysis_run", lambda **kw: log["create"].append(kw) or "run-new")
    monkeypatch.setattr(db, "update_game_analysis_status", lambda gid, s: log["status"].append(s))
    monkeypatch.setattr(db, "insert_move", lambda **kw: f"move-{kw['ply']}")
    monkeypatch.setattr(db, "insert_move_eval", lambda **kw: None)
    monkeypatch.setattr(db, "get_move_eval_id", lambda run_id, move_id: f"eval-{move_id}")
    monkeypatch.setattr(db, "insert_mistake", lambda **kw: None)
    monkeypatch.setattr(db, "complete_analysis_run", lambda run_id, gid: log["complete"].append((run_id, gid)))
    monkeypatch.setattr(
        db, "fail_analysis_run",
        lambda run_id, gid, mark_game_failed=True: log["fail"].append((run_id, gid, mark_game_failed)),
    )
    monkeypatch.setattr(db, "requeue_puzzles", lambda uid, gid: log["requeue"].append(gid))
    monkeypatch.setattr(db, "enqueue_job", lambda uid, gid, kind: log["enqueue"].append(kind))
    monkeypatch.setattr(reclassify, "reclassify_game", lambda gid, run_id: None)
    log["current"] = current  # type: ignore[assignment]
    return log


def _matching_run(**overrides):
    run = {
        "id": "run-old",
        "engine_name": "FakeFish",
        "engine_version": "1",
        "depth": settings.analysis_depth,
        "multipv": settings.analysis_multipv,
        "classifier_version": CLASSIFIER_VERSION,
    }
    run.update(overrides)
    return run


def test_new_run_records_classifier_version_and_becomes_current(calls):
    analysis.analyze_game({"game_id": "g-1"}, _Engine())

    assert calls["create"][0]["classifier_version"] == CLASSIFIER_VERSION
    assert calls["complete"] == [("run-new", "g-1")]
    assert calls["fail"] == []
    assert calls["enqueue"] == ["generate_puzzles"]  # reviews are on demand (ADR 0014)


def test_failed_analysis_marks_run_and_game_failed(calls):
    with pytest.raises(chess.engine.EngineTerminatedError):
        analysis.analyze_game({"game_id": "g-1"}, _Engine(fail_on_call=3))

    assert calls["fail"] == [("run-new", "g-1", True)]
    assert calls["status"] == ["running"]
    assert calls["complete"] == []
    assert calls["enqueue"] == []


def test_same_settings_are_skipped_but_follow_ups_are_ensured(calls):
    calls["current"]["run"] = _matching_run()

    analysis.analyze_game({"game_id": "g-1"}, _Engine())

    assert calls["create"] == []
    assert calls["enqueue"] == ["generate_puzzles"]  # reviews are on demand (ADR 0014)


@pytest.mark.parametrize(
    "changed",
    [{"classifier_version": None}, {"classifier_version": "1"}, {"depth": 99}, {"engine_version": "0"}],
)
def test_changed_settings_add_a_new_run(calls, changed):
    calls["current"]["run"] = _matching_run(**changed)

    analysis.analyze_game({"game_id": "g-1"}, _Engine())

    assert len(calls["create"]) == 1
    assert calls["complete"] == [("run-new", "g-1")]


def test_nothing_is_ever_deleted():
    assert not hasattr(db, "clear_game_analysis")


def test_reclassify_reads_only_the_run_being_built(monkeypatch):
    seen = {}
    monkeypatch.setattr(db, "fetch_mistakes_for_reclassify", lambda gid, run_id: seen.update(args=(gid, run_id)) or [])

    reclassify.reclassify_game("g-1", "run-new")

    assert seen["args"] == ("g-1", "run-new")


# ADR 0018: an engine analysis records the band it judged the game at.
@pytest.mark.parametrize(
    ("meta", "band"),
    [
        ({"user_color": "white", "user_rating": 1850, "player_rating_band": 600}, 1600),
        ({"user_color": "white", "user_rating": None, "player_rating_band": 700}, 0),
        ({"user_color": "white"}, None),
    ],
)
def test_run_records_the_games_rating_band(calls, monkeypatch, meta, band):
    monkeypatch.setattr(db, "get_game_metadata", lambda gid: meta)
    analysis.analyze_game({"game_id": "g1"}, _Engine())
    assert calls["create"][0]["rating_band"] == band
    assert calls["create"][0]["classifier_version"] == CLASSIFIER_VERSION


# --- ADR 0021: first pass -------------------------------------------------------------------

FIRST_PASS = {"game_id": "g-1", "payload": {"first_pass": True}}


def test_first_pass_analyzes_at_the_first_pass_depth(calls):
    engine = _Engine()
    analysis.analyze_game(FIRST_PASS, engine)

    assert engine.depths == {settings.first_pass_depth}  # the search itself, not only the label
    assert calls["create"][0]["depth"] == settings.first_pass_depth
    assert calls["create"][0]["multipv"] == settings.analysis_multipv  # puzzles need multi-PV
    assert calls["complete"] == [("run-new", "g-1")]
    assert calls["requeue"] == []


def test_a_normal_job_analyzes_at_full_depth(calls):
    engine = _Engine()
    analysis.analyze_game({"game_id": "g-1", "payload": {}}, engine)

    assert engine.depths == {settings.analysis_depth}
    assert calls["create"][0]["depth"] == settings.analysis_depth


@pytest.mark.parametrize("depth", [settings.analysis_depth, settings.first_pass_depth])
def test_first_pass_never_replaces_a_finished_analysis(calls, depth):
    calls["current"]["run"] = _matching_run(depth=depth)

    analysis.analyze_game(FIRST_PASS, _Engine())

    assert calls["create"] == []
    assert calls["enqueue"] == ["generate_puzzles"]


def test_full_depth_run_supersedes_the_first_pass_and_requeues_puzzles(calls):
    calls["current"]["run"] = _matching_run(depth=settings.first_pass_depth)

    analysis.analyze_game({"game_id": "g-1"}, _Engine())

    assert calls["create"][0]["depth"] == settings.analysis_depth
    assert calls["complete"] == [("run-new", "g-1")]  # a new current run; the old one is kept
    assert calls["requeue"] == ["g-1"]


def test_other_reanalysis_does_not_requeue_puzzles(calls):
    calls["current"]["run"] = _matching_run(classifier_version="1")

    analysis.analyze_game({"game_id": "g-1"}, _Engine())

    assert calls["requeue"] == []


def test_reanalysis_keeps_the_game_done_while_running_and_after_a_failure(calls):
    calls["current"]["run"] = _matching_run(depth=settings.first_pass_depth)

    with pytest.raises(chess.engine.EngineTerminatedError):
        analysis.analyze_game({"game_id": "g-1"}, _Engine(fail_on_call=3))

    assert calls["status"] == []  # never flipped to 'running'
    assert calls["fail"] == [("run-new", "g-1", False)]  # the run fails; the game stays 'done'
