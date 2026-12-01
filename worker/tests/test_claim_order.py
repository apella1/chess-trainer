"""
ADR 0014: reviews are on demand. Requested reviews are claimed first (a user is waiting on the
game page), then puzzles (cheap), then the analysis backlog. The SQL behaviour is covered against
a real Postgres in test_db.py.

Pure tests: no database, no engine, no network.
"""

from worker import db, main


def test_claim_order_is_reviews_then_puzzles_then_analysis():
    assert db.CLAIM_KIND_ORDER == ("coach_answer", "review_game", "generate_puzzles", "analyze_game")


def test_the_f21_review_slot_is_gone():
    assert not hasattr(main, "ClaimPolicy")
    assert not hasattr(main, "REVIEW_EVERY_N_ANALYSES")
