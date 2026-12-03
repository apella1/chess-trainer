"""
ADR 0024: the training content (api/src/main/resources/content) is checked like the coach's
answers. Every line and practice position is legal and matches its compiled fields, course text
names only moves from its step's lines, the engine agrees with how each move is presented, and
every bundled item records its source and license.

The content lives with the API; `make test-worker` mounts it at CONTENT_DIR. Run outside the
container, the tests read it from the repository.
"""

import io
import json
import os
import re
from pathlib import Path

import chess
import chess.pgn
import pytest

from worker import winprob
from worker.engine import EngineWrapper
from worker.llm import _COACH_MOVE, _NUMBERED_MOVE, _normalize_san


def _content_dir() -> Path:
    env = os.environ.get("CONTENT_DIR")
    return Path(env) if env else Path(__file__).resolve().parents[2] / "api" / "src" / "main" / "resources" / "content"


CONTENT = _content_dir()
pytestmark = pytest.mark.skipif(not CONTENT.is_dir(), reason=f"content not mounted at {CONTENT}")

# Course moves are judged at the club band's thresholds (1200-1599).
COURSE_CHECK_BAND = 1200
COURSE_CHECK_DEPTH = 16
MOVE_NUMBER = re.compile(r"^\d+\.(?:\.\.)?")
LEVELS = {"beginner", "club", "intermediate"}


def _courses() -> list[dict]:
    return [json.loads(p.read_text()) for p in sorted((CONTENT / "courses").glob("*.json"))]


def _themes() -> dict:
    return json.loads((CONTENT / "themes.json").read_text())


def _line(movetext: str) -> list[tuple[str, str]]:
    """(SAN, annotation) for each move of a line."""
    moves = []
    for token in movetext.split():
        token = MOVE_NUMBER.sub("", token)
        if token:
            san = token.rstrip("?!")
            moves.append((san, token[len(san):]))
    return moves


def _steps():
    for course in _courses():
        for step in course["steps"]:
            yield course, step


def test_there_is_a_course_with_ordered_steps():
    courses = _courses()
    assert courses, "no course files"
    for course in courses:
        assert course["id"] and course["title"] and course["license"] and course["linesSource"]
        assert course["level"] in LEVELS
        ids = [s["id"] for s in course["steps"]]
        assert len(ids) == len(set(ids))
        for step in course["steps"]:
            assert step["paragraphs"] and step["lines"] and step["practice"], step["id"]


def test_course_lines_are_legal_and_practice_positions_match_them():
    for course, step in _steps():
        lines = {}
        for line in step["lines"]:
            board = chess.Board()
            for san, _ in _line(line["moves"]):
                board.push_san(san)  # raises on an illegal or ambiguous move
            lines[line["id"]] = [san for san, _ in _line(line["moves"])]
        ids = [p["id"] for p in step["practice"]]
        assert len(ids) == len(set(ids)), step["id"]
        for practice in step["practice"]:
            board = chess.Board()
            sans = lines[practice["line"]]
            for san in sans[: practice["after"]]:
                board.push_san(san)
            move = board.parse_san(sans[practice["after"]])
            where = f"{course['id']}/{step['id']}/{practice['id']}"
            assert practice["fen"] == board.fen(), where
            assert practice["solutionUci"] == [move.uci()], where
            assert practice["solutionSan"] == board.san(move), where
            assert practice["sideToMove"] == ("white" if board.turn else "black"), where
            assert practice["prompt"].startswith(("White", "Black")), where


def test_course_text_names_only_moves_from_its_lines():
    """The grounding rule of reviews and the coach (AGENTS rule 5), applied to written content."""
    for course, step in _steps():
        allowed = {_normalize_san(san) for line in step["lines"] for san, _ in _line(line["moves"])}
        texts = step["paragraphs"] + [p["prompt"] for p in step["practice"]]
        for text in texts:
            named = [m.group(1) for m in _COACH_MOVE.finditer(text)]
            named += [m.group(1) for m in _NUMBERED_MOVE.finditer(text)]
            unknown = sorted({m for m in named if _normalize_san(m) not in allowed})
            assert not unknown, f"{course['id']}/{step['id']} names moves not in its lines: {unknown}"


def test_the_grounding_check_catches_a_move_outside_the_lines():
    allowed = {_normalize_san(san) for san, _ in _line("1.e4 e5 2.Nf3 Nc6 3.Bb5")}
    text = "After 3.Bb5 White can also play 4.Bxc6 at once."
    named = [m.group(1) for m in _COACH_MOVE.finditer(text)]
    assert [m for m in named if m not in allowed] == ["Bxc6"]


@pytest.mark.engine
def test_the_engine_agrees_with_how_each_course_move_is_presented():
    """
    Moves without a mark are sound (they lose less than the club band's mistake threshold); a move
    marked "?" or "??" is an error (at least the mistake threshold); "?!" is an inaccuracy.
    """
    thresholds = winprob.thresholds_for_band(COURSE_CHECK_BAND)
    engine = EngineWrapper()
    engine.start()
    cache: dict[str, dict] = {}

    def analyse(board: chess.Board) -> dict:
        key = board.fen()
        if key not in cache:
            cache[key] = engine.analyse(board, depth=COURSE_CHECK_DEPTH, multipv=1, game=object())[0]
        return cache[key]

    def win_pct(info: dict, color: chess.Color) -> float:
        return winprob.centipawns_to_win_pct(info["score"].pov(color).score(mate_score=10_000))

    problems = []
    try:
        for course, step in _steps():
            for line in step["lines"]:
                board = chess.Board()
                for san, mark in _line(line["moves"]):
                    mover = board.turn
                    best = analyse(board)
                    board.push_san(san)
                    loss = win_pct(best, mover) - win_pct(analyse(board), mover)
                    where = f"{course['id']}/{line['id']} {san}{mark} loses {loss:.1f}"
                    if mark in ("?", "??") and loss < thresholds.mistake:
                        problems.append(f"{where}: marked as a mistake but is not one")
                    elif mark == "?!" and not (thresholds.inaccuracy <= loss < thresholds.mistake):
                        problems.append(f"{where}: marked as an inaccuracy")
                    elif mark == "" and loss >= thresholds.mistake:
                        problems.append(f"{where}: presented as sound but is a mistake")
    finally:
        engine.stop()
    assert not problems, "\n".join(problems)


def test_themes_have_a_level_and_an_order():
    catalogue = _themes()
    assert catalogue["license"]
    assert [lv["id"] for lv in catalogue["levels"]] == ["beginner", "club", "intermediate"]
    ids = [t["id"] for t in catalogue["themes"]]
    assert len(ids) == len(set(ids))
    order = [lv["id"] for lv in catalogue["levels"]]
    # Listed by level, so catalogue order is the "learn next" order.
    assert [order.index(t["level"]) for t in catalogue["themes"]] == sorted(order.index(t["level"]) for t in catalogue["themes"])
    for t in catalogue["themes"]:
        assert t["title"] and t["description"] and t["lichessTag"], t["id"]


def test_supplementary_puzzles_record_their_source_and_are_playable():
    doc = json.loads((CONTENT / "lichess_puzzles.json").read_text())
    assert doc["license"] == "CC0-1.0"
    assert doc["source"].startswith("Lichess puzzle database") and doc["sha256"] and doc["fileDate"]
    catalogue = _themes()
    themes = {t["id"]: t for t in catalogue["themes"]}
    ids = [p["id"] for p in doc["puzzles"]]
    assert len(ids) == len(set(ids))
    assert {p["theme"] for p in doc["puzzles"]} == set(themes)
    # ADR 0034 §8: every theme has at least 15 puzzles in each 200-point slice from 800 to 2199.
    for theme in themes:
        ratings = [p["rating"] for p in doc["puzzles"] if p["theme"] == theme]
        for low in range(800, 2200, 200):
            assert sum(low <= r < low + 200 for r in ratings) >= 15, (theme, low)
    for p in doc["puzzles"]:
        assert isinstance(p["rating"], int), p["id"]
        assert p["url"] == f"https://lichess.org/training/{p['id']}"
        board = chess.Board(p["fen"])
        assert board.is_valid(), p["id"]
        for uci in p["solution"]:
            move = chess.Move.from_uci(uci)
            assert move in board.legal_moves, p["id"]
            board.push(move)


def test_master_games_are_legal_and_record_source_and_license():
    text = (CONTENT / "master_games.pgn").read_text()
    stream = io.StringIO(text)
    games = []
    while (game := chess.pgn.read_game(stream)) is not None:
        games.append(game)
    assert len(games) >= 5
    for game in games:
        h = game.headers
        assert not game.errors, h["White"]
        assert h["Source"].startswith("https://") and h["License"].startswith("Public domain")
        assert h["Level"] in LEVELS and h["Theme"]
        assert h["Result"] in ("1-0", "0-1", "1/2-1/2")
        assert len(list(game.mainline_moves())) > 20


def test_master_game_mistake_types_are_classifier_types():
    """ADR 0026 §6: a master game is recommended for the mistake types its header lists."""
    from worker import classify

    known = set(re.findall(r"^\d+\.\s+(\w+)", classify.__doc__, re.M)) - {"other"}
    stream = io.StringIO((CONTENT / "master_games.pgn").read_text())
    listed = 0
    while (game := chess.pgn.read_game(stream)) is not None:
        for t in filter(None, game.headers.get("MistakeTypes", "").split(",")):
            assert t.strip() in known, t
            listed += 1
    assert listed >= 1


def test_courses_name_the_openings_they_teach():
    """ADR 0026 §6: a course is recommended from the ECO codes of the player's games."""
    for path in sorted((CONTENT / "courses").glob("*.json")):
        course = json.loads(path.read_text())
        assert course["eco"], path.name
        for r in course["eco"]:
            assert re.fullmatch(r"[A-E]\d\d(-[A-E]\d\d)?", r), r
