"""
ADR 0020: a review job records its id on the review it writes. A retry of a job whose review is
already stored must not call the LLM or write again; a regenerate job always writes a new revision.

Pure tests: db and LLM are monkeypatched; no network.
"""

import pytest

from worker import review


@pytest.fixture
def calls(monkeypatch):
    seen: dict = {"llm": 0, "stored": []}
    monkeypatch.setattr(review.db, "review_exists", lambda gid, model, pv: False)
    monkeypatch.setattr(review, "build_facts", lambda gid: {"top_mistakes": []})
    monkeypatch.setattr(review.db, "get_latest_analysis_run_id", lambda gid: "run-1")

    def fake_llm(facts):
        seen["llm"] += 1
        return {"summary": "s"}, "ok"

    monkeypatch.setattr(review, "generate_review", fake_llm)
    monkeypatch.setattr(review.db, "insert_review", lambda **kw: seen["stored"].append(kw["job_id"]))
    return seen


def test_a_retried_job_whose_review_is_stored_does_nothing(monkeypatch, calls):
    monkeypatch.setattr(review.db, "review_exists_for_job", lambda jid: True)
    review.review_game({"id": "job-1", "game_id": "g-1", "payload": {"on_demand": True, "regenerate": True}})
    assert calls == {"llm": 0, "stored": []}


def test_the_review_is_stored_with_its_job(monkeypatch, calls):
    monkeypatch.setattr(review.db, "review_exists_for_job", lambda jid: False)
    review.review_game({"id": "job-2", "game_id": "g-1", "payload": {"on_demand": True, "regenerate": True}})
    assert calls == {"llm": 1, "stored": ["job-2"]}
