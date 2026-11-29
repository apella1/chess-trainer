"""
F21: per-game pipeline priority. Puzzles follow each analysis immediately (claim order puts
generate_puzzles first), and reviews get a slot after every REVIEW_EVERY_N_ANALYSES analyses
instead of waiting for the whole analysis backlog.

Pure tests: no database, no engine, no network.
"""

from worker import db
from worker.main import REVIEW_EVERY_N_ANALYSES, ClaimPolicy


def test_starts_without_review_preference():
    assert ClaimPolicy().prefer_review is False


def test_prefers_review_after_n_analyses():
    policy = ClaimPolicy()
    for _ in range(REVIEW_EVERY_N_ANALYSES - 1):
        policy.record("analyze_game")
    assert policy.prefer_review is False
    policy.record("analyze_game")
    assert policy.prefer_review is True


def test_claiming_a_review_resets_the_count():
    policy = ClaimPolicy()
    for _ in range(REVIEW_EVERY_N_ANALYSES):
        policy.record("analyze_game")
    policy.record("review_game")
    assert policy.prefer_review is False


def test_puzzle_jobs_do_not_count_as_analyses():
    policy = ClaimPolicy()
    for _ in range(REVIEW_EVERY_N_ANALYSES * 3):
        policy.record("generate_puzzles")
    assert policy.prefer_review is False


def test_claim_order_puts_puzzles_before_analysis():
    assert db.CLAIM_KIND_ORDER["normal"][0] == "generate_puzzles"
    assert db.CLAIM_KIND_ORDER["normal"].index("generate_puzzles") < db.CLAIM_KIND_ORDER["normal"].index(
        "analyze_game"
    )


def test_review_slot_order_puts_reviews_first():
    assert db.CLAIM_KIND_ORDER["review_slot"][0] == "review_game"


def test_claim_job_passes_the_chosen_order(monkeypatch):
    captured: dict = {}

    class _Conn:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def execute(self, sql, params):
            captured["sql"], captured["params"] = sql, params

            class _R:
                def fetchone(self):
                    return None

            return _R()

    monkeypatch.setattr(db, "get_conn", lambda: _Conn())
    db.claim_job("inst-1", prefer_review=True)
    assert captured["params"] == ("inst-1", *db.CLAIM_KIND_ORDER["review_slot"])
    db.claim_job("inst-1")
    assert captured["params"] == ("inst-1", *db.CLAIM_KIND_ORDER["normal"])


def test_claim_skips_jobs_whose_retry_delay_has_not_passed(monkeypatch):
    """F18: fail_job delays a retry by moving created_at into the future; the claim must honour it."""
    captured: dict = {}

    class _Conn:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def execute(self, sql, params):
            captured["sql"] = " ".join(sql.split())

            class _R:
                def fetchone(self):
                    return None

            return _R()

    monkeypatch.setattr(db, "get_conn", lambda: _Conn())
    db.claim_job("inst-1")
    where = captured["sql"].split("WHERE status = 'pending'")[1].split("ORDER BY")[0]
    assert "created_at <= now()" in where
