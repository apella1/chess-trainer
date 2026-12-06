"""
ADR 0043 §4: the facts describe the board, and claims of a piece on a square are checked against
it. The owner's report: qwen3:8b mixed up piece colours and squares. Pure tests, no network.
"""

import chess
import pytest

from tests.test_coach import CTX, FEN_BEFORE, _NoThreatEngine
from worker import coach, facts, llm
from worker.boardtext import position_in_words, side_pieces

START = chess.Board()


def test_the_position_in_words_lists_each_sides_pieces_by_square():
    words = position_in_words(START)
    assert words["white"] == "king e1; queen d1; rooks a1, h1; bishops c1, f1; knights b1, g1; pawns a2, b2, c2, d2, e2, f2, g2, h2"
    assert words["black"].startswith("king e8; queen d8")
    assert words["to_move"] == "white"
    assert side_pieces(chess.Board("8/8/8/8/8/8/8/K7 w - - 0 1"), chess.BLACK) == "no pieces"


def test_coach_facts_carry_both_positions_and_their_fens():
    f = coach.game_move_facts(CTX, _NoThreatEngine())
    assert f["fen_before"] == FEN_BEFORE
    assert "queen e2" in f["position_before_move"]["black"]
    assert "bishops e2, f4" in f["position_after_move"]["white"]
    assert f["position_before_move"]["to_move"] == "white"


def test_puzzle_facts_carry_the_position():
    ctx = {"fen": FEN_BEFORE, "solution_uci": ["c3e2"], "themes": [], "source_san": None}
    f = coach.puzzle_facts(ctx, _NoThreatEngine())
    assert f["fen"] == FEN_BEFORE and "knight c3" in f["position"]["white"]


FACTS = coach.game_move_facts(CTX, _NoThreatEngine())


@pytest.mark.parametrize("answer", [
    "The black queen on e2 gives check.",           # before the move
    "White's bishop on f4 is the piece at risk.",   # before, possessive colour
    "Your bishop on e2 blocks the check.",           # after the move (no colour named)
    "After the recapture the knight on e2 guards the bishop.",  # along the best line
    "The black bishop from d6 takes on f4.",         # "from"
])
def test_true_piece_claims_pass(answer):
    assert llm.validate_coach_answer(answer, FACTS) == []


@pytest.mark.parametrize("answer,problem", [
    ("The white queen on e2 gives check.", "'white queen on e2' (black queen there)"),    # colour mixed up
    ("The knight on e5 is strong.", "'knight on e5' (nothing there)"),                     # no piece there
    ("Black's rook on a1 is trapped.", "'Black's rook on a1' (white rook there)"),
])
def test_wrong_piece_claims_are_flagged(answer, problem):
    errors = llm.validate_coach_answer(answer, FACTS)
    assert any("places pieces where the board does not" in e and problem in e for e in errors), errors


def test_review_key_moments_carry_the_position_and_claims_are_checked(monkeypatch):
    fen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
    mistake = {"ply": 5, "san": "h3", "best_san": "Bb5", "fen_before": fen, "win_pct_loss": 12.4,
               "type": "opening_error", "tags": [], "phase": "opening"}
    f = {"top_mistakes": [mistake | {"position_before": position_in_words(chess.Board(fen))}]}
    prompt = llm.build_prompt(f)
    assert "Before the move, white to move. White: king e1" in prompt
    assert "knights b1, f3" in prompt

    def review(text):
        return {"summary": text, "result_explanation": "", "key_moments": [
            {"ply": 5, "san": "h3", "what_happened": "", "better_move": "Bb5", "lesson": ""}],
            "strengths": [], "habit_to_fix": "", "practice_suggestion": ""}

    assert llm.validate_review(review("Your knight on f3 was fine; the bishop on b5 would pin the knight on c6."), f) == []
    errors = llm.validate_review(review("The white knight on c6 was loose."), f)
    assert any("'white knight on c6' (black knight there)" in e for e in errors)


def test_facts_builder_adds_the_position_before_each_mistake(monkeypatch):
    fen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
    monkeypatch.setattr(facts.db, "get_game_metadata", lambda gid: {"user_color": "white"})
    monkeypatch.setattr(facts.db, "fetch_mistakes_with_evals", lambda gid: [
        {"ply": 5, "san": "h3", "color": "white", "best_uci": "f1b5", "fen_before": fen, "win_pct_loss": 12.4}])
    monkeypatch.setattr(facts.db, "fetch_moves_with_evals", lambda gid: [{"ply": 1}])
    monkeypatch.setattr(facts, "users_own_mistakes", lambda ms, color: ms)
    built = facts.build_facts("g1")
    assert built["top_mistakes"][0]["position_before"]["white"].startswith("king e1")


def test_the_prompt_versions_were_bumped():
    assert (llm.REVIEW_PROMPT_VERSION, llm.COACH_PROMPT_VERSION, coach.COACH_FACTS_VERSION) == ("v4", "c3", "f4")


def test_lines_say_who_plays_each_move():
    from worker.boardtext import line_by_side
    assert line_by_side(chess.STARTING_FEN, ["e4", "e5", "Nf3"]) == "white e4, black e5, white Nf3"
    assert FACTS["best_line_by_side"].startswith("white ")
    assert FACTS["reply_line_by_side"].startswith("black ")


# The eval's elephant trap (make llm-eval): after 6.Nxd5? Nxd5! 7.Bxd8 Bb4+, qwen3:8b wrote
# "Black can play Bxd8", a move only White plays.
ELEPHANT = {"fen_before": "r1bqkb1r/pppn1ppp/5n2/3p2B1/3P4/2N5/PP2PPPP/R2QKBNR w KQkq - 0 6",
            "move_played": "Nxd5", "best_line": ["e3"],
            "fen_after": "r1bqkb1r/pppn1ppp/5n2/3N2B1/3P4/8/PP2PPPP/R2QKBNR b KQkq - 0 6",
            "reply_line": ["Nxd5", "Bxd8", "Bb4+", "Qd2", "Bxd2+"]}


@pytest.mark.parametrize("answer", [
    "After Nxd5, Black can play Bxd8.",
    "White answers with Bb4+.",
    "white takes Bxd2+ and wins.",
])
def test_a_move_given_to_the_wrong_side_is_flagged(answer):
    errors = llm.side_claim_errors(answer, llm.coach_lines(ELEPHANT))
    assert len(errors) == 1, errors


@pytest.mark.parametrize("answer", [
    "Black answers Nxd5, and if White plays Bxd8, Black plays Bb4+.",
    "White should play e3.",
    "White played Nxd5.",
    "Black can play Nxd5.",  # both sides capture on d5 in these lines
    "White plays Qe2.",      # a move not in the facts: the move rule's job, not this one
])
def test_moves_given_to_the_right_side_pass(answer):
    assert llm.side_claim_errors(answer, llm.coach_lines(ELEPHANT)) == []


def test_review_side_claims_are_checked():
    fen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"
    f = {"top_mistakes": [{"ply": 5, "san": "h3", "best_san": "Bb5", "fen_before": fen, "win_pct_loss": 12.4}]}
    review = {"summary": "Black should have played Bb5.", "result_explanation": "", "key_moments": [
        {"ply": 5, "san": "h3", "what_happened": "", "better_move": "Bb5", "lesson": ""}],
        "strengths": [], "habit_to_fix": "", "practice_suggestion": ""}
    assert any("wrong side" in e for e in llm.validate_review(review, f))
