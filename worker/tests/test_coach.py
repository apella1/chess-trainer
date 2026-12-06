"""
ADR 0022: coach facts come from the engine pipeline, answers are validated against them, and a
question is answered once.

Pure tests (db and Ollama mocked) plus one engine test for the threat search.
"""

import chess
import chess.engine
import pytest

from worker import coach, db, llm
from worker.engine import EngineWrapper

# 11...Qxe2+ in fixtures/pgn/missed_recapture.pgn: White must recapture. 12.Bxe2? drops the bishop
# on f4 to 12...Bxf4; 12.Nxe2 keeps it.
FEN_BEFORE = "r3k1nr/pppb1ppp/3b4/8/5B2/2NP4/PPP1q1PP/R3KB1R w KQkq - 0 12"


def _after(fen: str, uci: str) -> str:
    board = chess.Board(fen)
    board.push(chess.Move.from_uci(uci))
    return board.fen()


FEN_AFTER = _after(FEN_BEFORE, "f1e2")

CTX = {
    "move": {
        "ply": 23, "san": "Bxe2", "uci": "f1e2", "color": "white", "user_color": "white",
        "fen_before": FEN_BEFORE, "fen_after": FEN_AFTER, "classification": "blunder",
        "win_pct_before": 51.44, "win_pct_after": 13.9, "win_pct_loss": 37.54, "best_uci": "c3e2",
        "pv_json": [{"moves": ["c3e2", "d6f4", "e2f4"]}],
        "mistake_type": "hanging_piece", "mistake_tags": [],
    },
    "next": {"ply": 24, "pv_json": [{"moves": ["d6f4", "e2f3"]}]},
}


class _NoThreatEngine:
    """Every position evaluates the same, so no threat is reported."""

    def analyse(self, board, depth, multipv, game=None):
        move = next(iter(board.legal_moves))
        return [{"score": chess.engine.PovScore(chess.engine.Cp(0), board.turn), "pv": [move]}]


# --- facts -----------------------------------------------------------------------------------

def test_lines_are_converted_to_san_and_stop_at_an_illegal_move():
    sans, end = coach.line_san(FEN_BEFORE, ["c3e2", "d6f4", "a1a1", "e2f4"])
    assert sans == ["Nxe2", "Bxf4"]
    assert end.fen().startswith("r3k1nr/pppb1ppp/8/8/5b2/3P4/PPP1N1PP/R3KB1R w")


def test_material_balance_counts_pawns_from_one_side():
    board = chess.Board(FEN_BEFORE)
    assert coach.material_balance(board, chess.WHITE) == -9  # Black's queen is on e2
    assert coach.material_balance(board, chess.BLACK) == 9


def test_hanging_pieces_are_attacked_and_undefended_or_attacked_by_a_cheaper_piece():
    after = chess.Board(FEN_AFTER)
    assert "white bishop on f4" in coach.hanging_pieces(after, chess.WHITE)
    # Before the move the black queen on e2 is attacked by a knight (cheaper): hanging.
    assert coach.hanging_pieces(chess.Board(FEN_BEFORE), chess.BLACK) == ["black queen on e2"]


def test_game_move_facts_hold_the_move_the_engine_line_and_the_reply():
    facts = coach.game_move_facts(CTX, _NoThreatEngine())

    assert facts["move_played"] == "Bxe2"
    assert facts["best_move"] == "Nxe2"
    assert facts["best_line"] == ["Nxe2", "Bxf4", "Nxf4"]
    assert facts["reply_line"] == ["Bxf4", "Bf3"]
    assert facts["best_move_was_played"] is False
    assert facts["players_move"] is True
    assert facts["win_pct_lost"] == 37.5
    assert facts["threat_before_move"] is None  # White is in check: no threat search
    assert facts["material_for_mover"] == {"before_move": -9, "after_best_line": 0, "after_reply_line": -3}
    assert "white bishop on f4" in facts["hanging_after_move"]["mover"]
    assert facts["mover_in_check_before_move"] is True


def test_a_move_in_a_master_game_is_nobodys_move():
    """ADR 0024: master games have no player, so the facts say neither "yours" nor "theirs"."""
    master = {"move": {**CTX["move"], "user_color": None}, "next": CTX["next"]}
    assert coach.game_move_facts(master, _NoThreatEngine())["players_move"] is None
    opponents = {"move": {**CTX["move"], "user_color": "black"}, "next": CTX["next"]}
    assert coach.game_move_facts(opponents, _NoThreatEngine())["players_move"] is False


def test_puzzle_facts_hold_the_solution_and_the_source_move():
    ctx = {
        "fen": FEN_BEFORE, "side_to_move": "white", "solution_uci": ["c3e2"], "themes": ["hanging_piece", "other"],
        "source_san": "Bxe2", "source_win_pct_loss": 37.54,
    }
    facts = coach.puzzle_facts(ctx, _NoThreatEngine())
    assert facts["solution"] == ["Nxe2"]
    assert facts["themes"] == ["hanging_piece"]
    assert facts["source"] == {"move_played_in_the_game": "Bxe2", "win_pct_lost": 37.5}
    assert facts["material_for_side_to_move"] == {"now": -9, "after_solution": 0}


# --- validation ------------------------------------------------------------------------------

FACTS = coach.game_move_facts(CTX, _NoThreatEngine())


@pytest.mark.parametrize(
    "answer",
    [
        "Recapture with the knight: Nxe2 keeps the bishop on f4 protected. After Bxe2, Bxf4 wins it.",
        "Your winning chances fell from 51.4% to 13.9%, a loss of 37.5%.",
        "The knight on c3 could take on e2. The pawn on d3 does not matter here.",
    ],
)
def test_grounded_answers_pass(answer):
    assert llm.validate_coach_answer(answer, FACTS) == []


@pytest.mark.parametrize(
    ("answer", "problem"),
    [
        ("Better was Nf3.", "moves not in the facts: Nf3"),
        ("12. e4 was the idea.", "moves not in the facts: e4"),
        ("Castle with O-O instead.", "moves not in the facts: O-O"),
        ("You lost 40% here.", "evaluation numbers not in the facts: 40%"),
        ("This is +1.5 for White.", "evaluation numbers not in the facts: +1.5"),
        ("", "empty"),
        ("x" * (llm.MAX_COACH_ANSWER_CHARS + 1), "exceeds"),
    ],
)
def test_ungrounded_answers_fail(answer, problem):
    assert any(problem in e for e in llm.validate_coach_answer(answer, FACTS))


def test_the_model_sees_the_facts_the_conversation_and_the_question():
    messages = llm.build_coach_messages(
        FACTS, [{"role": "user", "body": "Why?"}, {"role": "coach", "body": "Because."}], "And Nxe2?"
    )
    assert messages[0]["role"] == "system" and '"best_move": "Nxe2"' in messages[0]["content"]
    assert [m["role"] for m in messages[1:]] == ["user", "assistant", "user"]
    assert messages[-1]["content"] == "And Nxe2?"


def test_an_invalid_answer_is_retried_then_flagged(monkeypatch):
    calls = []
    monkeypatch.setattr(llm, "_chat", lambda m, s, **kw: calls.append(1) or {"answer": "Play Nf3."})
    answer, status = llm.generate_coach_answer(FACTS, [], "Why?")
    assert (answer, status) == ("Play Nf3.", "flagged")
    assert len(calls) == llm.MAX_COACH_ATTEMPTS


def test_a_valid_answer_on_a_later_attempt_is_ok(monkeypatch):
    outputs = iter([{"answer": "Play Nf3."}, {"answer": "Nxe2 keeps the bishop."}])
    monkeypatch.setattr(llm, "_chat", lambda m, s, **kw: next(outputs))
    assert llm.generate_coach_answer(FACTS, [], "Why?") == ("Nxe2 keeps the bishop.", "ok")


def test_no_output_at_all_is_an_outage_and_stores_nothing(monkeypatch):
    def down(m, s):
        raise ConnectionError("ollama down")
    monkeypatch.setattr(llm, "_chat", down)
    with pytest.raises(llm.CoachUnavailableError):
        llm.generate_coach_answer(FACTS, [], "Why?")


# --- the job ---------------------------------------------------------------------------------

@pytest.fixture
def stored(monkeypatch):
    log: dict = {"answers": [], "exists": False}
    monkeypatch.setattr(db, "coach_answer_exists", lambda mid: log["exists"])
    monkeypatch.setattr(db, "get_coach_question", lambda mid: {
        "id": mid, "thread_id": "t-1", "body": "Why is Bxe2 bad?", "created_at": "now",
        "game_id": "g-1", "ply": 23, "puzzle_id": None,
    })
    monkeypatch.setattr(db, "get_move_context", lambda gid, ply: CTX)
    monkeypatch.setattr(db, "fetch_coach_history", lambda tid, before, limit: [])
    monkeypatch.setattr(db, "insert_coach_answer", lambda **kw: log["answers"].append(kw))
    monkeypatch.setattr(coach, "generate_coach_answer", lambda f, h, q: ("Nxe2 keeps the bishop.", "ok"))
    return log


def test_the_job_stores_one_answer_with_its_facts_and_versions(stored):
    coach.answer_question({"id": "job-1", "payload": {"message_id": "m-1"}}, _NoThreatEngine())

    (answer,) = stored["answers"]
    assert answer["question_id"] == "m-1" and answer["job_id"] == "job-1"
    assert answer["validation_status"] == "ok"
    assert answer["prompt_version"] == llm.COACH_PROMPT_VERSION
    assert answer["facts_json"]["facts_version"] == coach.COACH_FACTS_VERSION
    assert answer["facts_json"]["best_move"] == "Nxe2"


def test_an_answered_question_is_skipped(stored):
    stored["exists"] = True
    coach.answer_question({"id": "job-1", "payload": {"message_id": "m-1"}}, _NoThreatEngine())
    assert stored["answers"] == []


def test_a_move_without_analysis_fails_the_job_for_a_retry(stored, monkeypatch):
    monkeypatch.setattr(db, "get_move_context", lambda gid, ply: None)
    with pytest.raises(ValueError):
        coach.answer_question({"id": "job-1", "payload": {"message_id": "m-1"}}, _NoThreatEngine())
    assert stored["answers"] == []


# --- the threat search, against Stockfish ----------------------------------------------------

@pytest.mark.engine
def test_the_threat_is_what_the_opponent_would_play_if_it_were_its_turn():
    # Black to move after 3.Qh5: White threatens Qxf7# (queen and bishop aim at f7).
    board = chess.Board("r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3")
    engine = EngineWrapper()
    engine.start()
    try:
        threat = coach.opponent_threat(board, engine)
    finally:
        engine.stop()
    assert threat == {"by": "white", "move": "Qxf7#", "line": ["Qxf7#"]}
