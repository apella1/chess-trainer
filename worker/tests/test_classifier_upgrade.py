"""
ADR 0018: the classifier upgrade runs from the claim loop. It refreshes rating bands once,
re-derives in batches until fewer than a full batch remain, and never raises.
"""

from worker import db, derive, main


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_bands_refresh_once_then_batches_run_until_done(monkeypatch):
    refreshes = {"n": 0}
    full = derive.REDERIVE_BATCH_SIZE
    batches = iter([(full, full), (full, full), (full, full), (3, 3)])
    clock = FakeClock()

    def batch(limit, skip):
        clock.now += main.UPGRADE_TIME_BUDGET_SECONDS / 2  # each batch uses half the budget
        return next(batches)

    monkeypatch.setattr(db, "refresh_rating_bands", lambda: refreshes.__setitem__("n", refreshes["n"] + 1) or 2)
    monkeypatch.setattr(derive, "rederive_batch", batch)
    u = main.ClassifierUpgrade(clock=clock)

    assert u.run_if_due() == 2 * full and not u.done  # stops when the time budget is used
    assert u.run_if_due() == full + 3 and u.done  # a short batch means none are left
    assert u.run_if_due() == 0  # finished: nothing more in this process
    assert refreshes["n"] == 1


def test_a_failure_is_retried_after_the_delay_and_never_raises(monkeypatch):
    calls = {"n": 0}

    def refresh():
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError('column "rating_band" does not exist')
        return 0

    monkeypatch.setattr(db, "refresh_rating_bands", refresh)
    monkeypatch.setattr(derive, "rederive_batch", lambda limit, skip: (0, 0))
    clock = FakeClock()
    u = main.ClassifierUpgrade(clock=clock)

    u.run_if_due()
    assert calls["n"] == 1 and not u.done
    clock.now += main.BACKFILL_RETRY_SECONDS - 1
    u.run_if_due()
    assert calls["n"] == 1
    clock.now += 1
    u.run_if_due()
    assert calls["n"] == 2 and u.done


def test_the_thread_body_waits_out_a_failure_then_finishes(monkeypatch):
    import threading

    calls = {"n": 0}

    def refresh():
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("not migrated yet")
        return 0

    monkeypatch.setattr(db, "refresh_rating_bands", refresh)
    monkeypatch.setattr(derive, "rederive_batch", lambda limit, skip: (0, 0))
    clock = FakeClock()
    stop = threading.Event()
    waits: list[float] = []

    def wait(seconds):
        waits.append(seconds)
        clock.now += seconds
        return False

    monkeypatch.setattr(stop, "wait", wait)
    u = main.ClassifierUpgrade(clock=clock)

    u.run_until_done(stop)

    assert u.done and calls["n"] == 2 and waits == [main.BACKFILL_RETRY_SECONDS]


def test_the_thread_body_stops_when_asked(monkeypatch):
    import threading

    monkeypatch.setattr(db, "refresh_rating_bands", lambda: 0)
    monkeypatch.setattr(derive, "rederive_batch", lambda limit, skip: (0, 0))
    stop = threading.Event()
    stop.set()
    u = main.ClassifierUpgrade(clock=FakeClock())
    u.run_until_done(stop)
    assert not u.done
