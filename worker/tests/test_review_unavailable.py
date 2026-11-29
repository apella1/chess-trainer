"""
F26: when Ollama gives no output, review_game stores nothing and raises, so the claim loop
retries the job with backoff instead of recording an empty flagged review.

Pure test: db and Ollama are monkeypatched.
"""

import pytest

from worker import llm, review


def test_outage_stores_nothing_and_raises(monkeypatch):
    inserted = []
    monkeypatch.setattr(review.db, "review_exists", lambda gid, model, pv: False)
    monkeypatch.setattr(review, "build_facts", lambda gid: {"top_mistakes": []})
    monkeypatch.setattr(review.db, "get_latest_analysis_run_id", lambda gid: "run-1")
    monkeypatch.setattr(review.db, "insert_review", lambda **kw: inserted.append(kw))

    def down(prompt):
        raise ConnectionError("Network is unreachable")

    monkeypatch.setattr(llm, "call_ollama", down)

    with pytest.raises(llm.ReviewUnavailableError):
        review.review_game({"game_id": "g-1"})
    assert inserted == []
