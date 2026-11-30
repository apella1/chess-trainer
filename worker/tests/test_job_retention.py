"""
Job retention scheduling (ADR 0016): runs at most once per interval, deletes in batches until a
short batch, honours JOB_RETENTION_DAYS = 0, and never raises into the claim loop.
"""

from pathlib import Path

from worker import main
from worker.config import Settings


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_runs_hourly_and_deletes_until_a_short_batch(monkeypatch):
    batches = [main.RETENTION_BATCH_SIZE, main.RETENTION_BATCH_SIZE, 7]
    calls = []

    def delete(days, batch):
        calls.append((days, batch))
        return batches.pop(0) if batches else 0

    monkeypatch.setattr(main, "delete_old_done_jobs", delete)
    monkeypatch.setattr(main.settings, "job_retention_days", 30)
    clock = FakeClock()
    r = main.JobRetention(clock=clock)

    assert r.run_if_due() == 2 * main.RETENTION_BATCH_SIZE + 7
    assert calls == [(30, main.RETENTION_BATCH_SIZE)] * 3

    clock.now += main.RETENTION_INTERVAL_SECONDS - 1
    assert r.run_if_due() == 0  # not due yet
    assert len(calls) == 3

    clock.now += 1
    r.run_if_due()
    assert len(calls) == 4


def test_zero_days_never_deletes(monkeypatch):
    monkeypatch.setattr(main, "delete_old_done_jobs", lambda d, b: (_ for _ in ()).throw(AssertionError("called")))
    monkeypatch.setattr(main.settings, "job_retention_days", 0)
    assert main.JobRetention(clock=FakeClock()).run_if_due() == 0


def test_a_database_error_does_not_raise(monkeypatch):
    def boom(days, batch):
        raise RuntimeError("connection lost")

    monkeypatch.setattr(main, "delete_old_done_jobs", boom)
    monkeypatch.setattr(main.settings, "job_retention_days", 30)
    assert main.JobRetention(clock=FakeClock()).run_if_due() == 0


def test_the_default_is_the_same_everywhere():
    """AGENTS 3.2: config.py, docker-compose.yml, .env.example and worker.md share the default."""
    root = Path(__file__).resolve().parents[2]
    default = Settings.model_fields["job_retention_days"].default
    assert default == 30
    if (root / "docker-compose.yml").exists():  # the repo root is not mounted in every test image
        assert f"JOB_RETENTION_DAYS: ${{JOB_RETENTION_DAYS:-{default}}}" in (root / "docker-compose.yml").read_text()
        assert f"JOB_RETENTION_DAYS={default}" in (root / ".env.example").read_text()
        assert f"| JOB_RETENTION_DAYS    | `{default}`" in (root / "docs" / "worker.md").read_text()
