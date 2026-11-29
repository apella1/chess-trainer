"""
F8: the review prompt version has one source, llm.REVIEW_PROMPT_VERSION, next to the prompt.
It is not an env var, so Compose or .env can no longer stamp reviews with the wrong version.

Pure tests: db and LLM are monkeypatched; no network.
"""

from worker import llm, review
from worker.config import settings


def test_prompt_version_is_not_configurable():
    assert not hasattr(settings, "review_prompt_version")
    assert isinstance(llm.REVIEW_PROMPT_VERSION, str) and llm.REVIEW_PROMPT_VERSION


def test_reviews_are_checked_and_stored_under_the_code_version(monkeypatch):
    seen: dict = {}
    monkeypatch.setattr(review.db, "review_exists", lambda gid, model, pv: seen.update(exists=pv) or False)
    monkeypatch.setattr(review, "build_facts", lambda gid: {"top_mistakes": []})
    monkeypatch.setattr(review.db, "get_latest_analysis_run_id", lambda gid: "run-1")
    monkeypatch.setattr(review, "generate_review", lambda facts: ({"summary": "s"}, "ok"))
    monkeypatch.setattr(review.db, "insert_review", lambda **kw: seen.update(stored=kw["prompt_version"]))

    review.review_game({"game_id": "g-1"})

    assert seen == {"exists": llm.REVIEW_PROMPT_VERSION, "stored": llm.REVIEW_PROMPT_VERSION}
