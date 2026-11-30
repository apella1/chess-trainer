"""
The difficulty backfill (ADR 0015) must survive a worker that starts before Flyway has applied
V13: it retries from the claim loop until it succeeds, and then never runs again.
"""

from worker import main, puzzles


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_a_failed_backfill_is_retried_after_the_delay_then_runs_once(monkeypatch):
    calls = {"n": 0}

    def backfill():
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError('relation "puzzles" does not exist')
        return 7

    monkeypatch.setattr(puzzles, "backfill_difficulty_priors", backfill)
    clock = FakeClock()
    b = main.DifficultyBackfill(clock=clock)

    b.run_if_due()  # schema not migrated yet: fails, does not raise
    assert not b.done and calls["n"] == 1

    clock.now += main.BACKFILL_RETRY_SECONDS - 1
    b.run_if_due()  # too soon to retry
    assert calls["n"] == 1

    clock.now += 1
    b.run_if_due()  # retried and succeeded
    assert b.done and calls["n"] == 2

    clock.now += 10_000
    b.run_if_due()  # never again in this process
    assert calls["n"] == 2
