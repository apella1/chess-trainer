"""
make llm-eval (ADR 0043 §6): the cases are valid, and the harness builds facts from the engine and
reports each answer. The engine and the model are fakes here: no Stockfish, no network.
"""

import json
from pathlib import Path

import chess
import chess.engine

from worker import llm, llm_eval

CASES = Path(__file__).resolve().parents[2] / "fixtures" / "llm_eval" / "cases.json"


class FakeEngine:
    def start(self):
        pass

    def stop(self):
        pass

    def analyse(self, board, depth, multipv, game=None):
        move = next(iter(board.legal_moves))
        return [{"score": chess.engine.PovScore(chess.engine.Cp(0), board.turn), "pv": [move]}]


def _cases_path():
    import os
    return Path(os.environ.get("FIXTURES_DIR", CASES.parent.parent)) / "llm_eval" / "cases.json"


def test_every_case_is_legal_and_ends_on_the_users_move():
    data = json.loads(_cases_path().read_text())
    assert len(data["questions"]) >= 3 and len(data["cases"]) >= 5
    for case in data["cases"]:
        ctx = llm_eval.case_context(case, FakeEngine())
        assert ctx["move"]["color"] == case["user_color"]
        assert chess.Board(ctx["move"]["fen_after"]).is_valid()


def test_the_harness_reports_each_answer_and_a_summary(monkeypatch, capsys, tmp_path):
    monkeypatch.setattr(llm_eval, "EngineWrapper", FakeEngine)
    answers = iter(["The knight on e5 is great.", "Your move gave away material."] * 50)
    monkeypatch.setattr(llm, "_chat", lambda m, s: {"answer": next(answers)})
    monkeypatch.setattr(llm, "call_model", lambda p: {
        "summary": "A short review.", "result_explanation": "", "key_moments": [], "strengths": [],
        "habit_to_fix": "", "practice_suggestion": ""})
    out = tmp_path / "eval.json"
    results = llm_eval.run(_cases_path(), out)
    data = json.loads(_cases_path().read_text())
    assert len(results) == len(data["cases"]) * (len(data["questions"]) + 1)
    first = results[0]
    assert first["kind"] == "coach" and first["attempts"] == 2 and first["status"] == "ok" and not first["first_try"]
    printed = capsys.readouterr().out
    assert "valid on the first try" in printed
    assert json.loads(out.read_text())["results"][0]["case"] == data["cases"][0]["id"]
