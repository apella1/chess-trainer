"""
F7: LLM review validation matches llm_reviews.md, and the prompt sends the best move as SAN.

Pure tests: Ollama is monkeypatched; no network.
"""

import pytest

from worker import facts, llm

# Position before White's 3rd move, 1. e4 e5 2. Nf3 Nc6: best move g1-b5 (Bb5).
FEN_BEFORE = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"


def _facts(**overrides):
    base = {
        "result": "loss",
        "user_color": "white",
        "user_rating": 1100,
        "opp_rating": 1120,
        "opp_username": "opp",
        "opening": {"eco": "C44", "name": "King's Knight Opening"},
        "time_class": "rapid",
        "time_control": "600",
        "total_moves": 40,
        "phase_mistake_counts": {"opening": 1, "middlegame": 1, "endgame": 0},
        "top_mistakes": [
            {"ply": 5, "san": "h3", "best_san": "Bb5", "best_uci": "f1b5", "win_pct_loss": 12.4,
             "type": "opening_error", "tags": [], "phase": "opening", "clock_ms": None},
            {"ply": 23, "san": "Nd4", "best_san": "Nf4", "best_uci": "e2f4", "win_pct_loss": 18.5,
             "type": "hanging_piece", "tags": [], "phase": "middlegame", "clock_ms": None},
        ],
    }
    base.update(overrides)
    return base


def _review(**overrides):
    base = {
        "summary": "You lost a piece in the middlegame.",
        "result_explanation": "The hanging knight decided the game.",
        "key_moments": [
            {"ply": 23, "san": "Nd4", "what_happened": "The knight was left undefended.",
             "better_move": "Nf4", "lesson": "Check what your move leaves hanging."},
        ],
        "strengths": ["Solid opening development."],
        "habit_to_fix": "Blunder check before every move.",
        "practice_suggestion": "Do hanging-piece puzzles.",
    }
    base.update(overrides)
    return base


class TestValidateReview:
    def test_valid_review_passes(self):
        assert llm.validate_review(_review(), _facts()) == []

    def test_san_must_match_that_ply(self):
        # "h3" is a facts SAN, but not the one played at ply 23.
        km = dict(_review()["key_moments"][0], san="h3")
        errors = llm.validate_review(_review(key_moments=[km]), _facts())
        assert any("san" in e and "23" in e for e in errors)

    def test_better_move_must_match_facts_best_san(self):
        km = dict(_review()["key_moments"][0], better_move="Qh5")
        errors = llm.validate_review(_review(key_moments=[km]), _facts())
        assert any("better_move" in e for e in errors)

    def test_better_move_ignores_check_and_annotation_marks(self):
        km = dict(_review()["key_moments"][0], better_move="Nf4+!")
        assert llm.validate_review(_review(key_moments=[km]), _facts()) == []

    def test_unknown_ply_fails(self):
        km = dict(_review()["key_moments"][0], ply=99)
        assert any("ply 99" in e for e in llm.validate_review(_review(key_moments=[km]), _facts()))

    def test_at_least_one_key_moment_when_facts_have_mistakes(self):
        errors = llm.validate_review(_review(key_moments=[]), _facts())
        assert any("key_moments" in e for e in errors)

    def test_zero_key_moments_ok_when_there_were_no_mistakes(self):
        review = _review(key_moments=[])
        assert llm.validate_review(review, _facts(top_mistakes=[])) == []

    def test_more_than_five_key_moments_fails(self):
        km = _review()["key_moments"][0]
        errors = llm.validate_review(_review(key_moments=[km] * 6), _facts())
        assert any("max 5" in e for e in errors)

    @pytest.mark.parametrize(
        "text",
        [
            "You dropped from +1.5 to -2.3 here.",
            "That cost about 250 centipawns.",
            "The engine says 180 cp.",
            "Your winning chances fell by 40%.",
        ],
    )
    def test_invented_evaluation_numbers_fail(self, text):
        errors = llm.validate_review(_review(summary=text), _facts())
        assert any("evaluation" in e for e in errors)

    @pytest.mark.parametrize(
        "text",
        [
            "This move lost 18.5% of your winning chances.",
            "About 12% of your chances went here.",  # 12.4 rounded
            "At 1100, focus on hanging pieces. Move 12 was the turning point.",
        ],
    )
    def test_facts_percentages_and_plain_numbers_are_allowed(self, text):
        assert llm.validate_review(_review(summary=text), _facts()) == []

    def test_numbers_checked_in_every_text_field(self):
        km = dict(_review()["key_moments"][0], lesson="That was worth +3.2.")
        errors = llm.validate_review(_review(key_moments=[km]), _facts())
        assert any("evaluation" in e for e in errors)

    def test_length_limits(self):
        assert any("summary" in e for e in llm.validate_review(_review(summary="x" * 601), _facts()))
        km = dict(_review()["key_moments"][0], lesson="x" * 401)
        assert any("lesson" in e for e in llm.validate_review(_review(key_moments=[km]), _facts()))


class TestGenerateReview:
    def test_at_most_three_ollama_calls_then_flagged(self, monkeypatch):
        calls = []

        def fake_call(prompt):
            calls.append(prompt)
            return _review(summary="You dropped from +1.5 to -2.3.")

        monkeypatch.setattr(llm, "call_ollama", fake_call)
        review, status = llm.generate_review(_facts())
        assert status == "flagged"
        assert len(calls) == llm.MAX_REVIEW_ATTEMPTS == 3
        assert review["summary"].startswith("You dropped")

    def test_no_output_at_all_raises_so_the_job_is_retried(self, monkeypatch):
        """F26: an Ollama outage is not a review. Nothing is stored; the claim loop retries."""
        calls = []

        def boom(prompt):
            calls.append(prompt)
            raise ConnectionError("ollama down")

        monkeypatch.setattr(llm, "call_ollama", boom)
        with pytest.raises(llm.ReviewUnavailableError, match="ollama down"):
            llm.generate_review(_facts())
        assert len(calls) == 3

    def test_network_errors_and_invalid_output_share_the_three_attempts(self, monkeypatch):
        """If any output was received, the last one is stored as flagged."""
        outputs = iter([ConnectionError("blip"), _review(summary="+1.5 to -2.3"), ConnectionError("blip")])

        def flaky(prompt):
            item = next(outputs)
            if isinstance(item, Exception):
                raise item
            return item

        monkeypatch.setattr(llm, "call_ollama", flaky)
        review, status = llm.generate_review(_facts())
        assert status == "flagged"
        assert review["summary"] == "+1.5 to -2.3"

    def test_call_ollama_has_no_inner_retry(self):
        assert not hasattr(llm.call_ollama, "retry")

    def test_valid_output_is_ok_on_first_call(self, monkeypatch):
        monkeypatch.setattr(llm, "call_ollama", lambda prompt: _review())
        assert llm.generate_review(_facts())[1] == "ok"


class TestPrompt:
    def test_prompt_uses_best_san_and_every_top_mistake(self):
        prompt = llm.build_prompt(_facts())
        assert "best was Bb5" in prompt and "best was Nf4" in prompt
        assert "f1b5" not in prompt

    def test_prompt_version_bumped_for_this_prompt(self):
        assert llm.REVIEW_PROMPT_VERSION == "v3"


def test_facts_include_best_san_from_engine_best_uci(monkeypatch):
    row = {
        "id": "m1", "kind": "mistake", "type": "opening_error", "tags": [], "phase": "opening",
        "classification": "mistake", "win_pct_before": 50.0, "win_pct_loss": 12.4,
        "best_uci": "f1b5", "best_eval_cp": 40, "second_best_eval_cp": 10,
        "fen_before": FEN_BEFORE, "color": "white", "ply": 5, "san": "h3",
        "clock_ms_remaining": None,
    }
    monkeypatch.setattr(facts.db, "get_game_metadata", lambda gid: {"user_color": "white"})
    monkeypatch.setattr(facts.db, "fetch_mistakes_with_evals", lambda gid: [row])
    monkeypatch.setattr(facts.db, "fetch_moves_with_evals", lambda gid: [{"ply": 1}])

    built = facts.build_facts("g-1")

    assert built["top_mistakes"][0]["best_san"] == "Bb5"
    assert built["top_mistakes"][0]["best_uci"] == "f1b5"
