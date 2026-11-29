"""
Phase 2 acceptance: fixture games produce the expected classifications in fixtures/expected/.

Runs the real pipeline (analysis.analyze_game) with real Stockfish at FIXTURE_DEPTH; only the
database is replaced (tests/fixture_analysis.py). Engine-marked: runs in the worker test image,
skipped without Stockfish. Regenerate expected files with scripts/update_fixtures.sh.
"""

import json
import shutil

import pytest

from worker.classify import CLASSIFIER_VERSION
from worker.config import settings

from .fixture_analysis import FIXTURE_USER_COLOR, analyze_fixture, expected_path

pytestmark = pytest.mark.engine


@pytest.fixture(scope="module")
def stockfish():
    if not shutil.which(settings.stockfish_path) and not shutil.which("stockfish"):
        pytest.skip(f"Stockfish not found at {settings.stockfish_path}")


@pytest.mark.parametrize("name", sorted(FIXTURE_USER_COLOR))
def test_fixture_matches_expected(name, stockfish):
    expected = json.loads(expected_path(name).read_text())
    assert expected["classifier_version"] == CLASSIFIER_VERSION, (
        "classifier version changed; regenerate with scripts/update_fixtures.sh and review the diff"
    )

    actual = analyze_fixture(name)

    assert actual["engine"] == expected["engine"], (
        f"fixtures were generated with {expected['engine']}, the engine is {actual['engine']}; "
        "regenerate with scripts/update_fixtures.sh and review the diff"
    )
    assert actual == expected


def test_results_do_not_depend_on_the_previous_game(stockfish):
    """F25 / Phase 5 determinism: one engine reused across games gives the fresh-engine result."""
    from worker.engine import EngineWrapper

    expected = json.loads(expected_path("middlegame_errors").read_text())
    shared = EngineWrapper()
    shared.start()
    try:
        for other in ("clock_game", "simple_game", "opening_only"):
            analyze_fixture(other, shared)
        first = analyze_fixture("middlegame_errors", shared)
        again = analyze_fixture("middlegame_errors", shared)
    finally:
        shared.stop()

    assert first == expected
    assert again == expected


def test_opening_blunder_is_flagged_with_real_engine():
    """F24 / ADR 0013: 3...Nf6?? (allows Qxf7#) is a blunder, not book, inside the opening window."""
    moves = {m["ply"]: m for m in json.loads(expected_path("simple_game").read_text())["moves"]}
    assert (moves[6]["san"], moves[6]["classification"]) == ("Nf6", "blunder")


def test_middlegame_fixture_records_only_the_users_errors():
    """Guards the fixture itself: errors after the book window, all on the user's side."""
    expected = json.loads(expected_path("middlegame_errors").read_text())
    user_parity = 0 if expected["user_color"] == "black" else 1
    assert expected["mistakes"], "the middlegame fixture must contain user mistakes"
    assert all(m["ply"] % 2 == user_parity for m in expected["mistakes"])
    assert all(m["ply"] > 10 for m in expected["mistakes"])
