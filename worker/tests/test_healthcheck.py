"""The worker's container healthcheck (worker.healthcheck)."""

from worker import healthcheck
from worker.healthcheck import HEARTBEAT_MAX_AGE_SECONDS, is_healthy, max_age


def test_a_fresh_heartbeat_is_healthy():
    assert is_healthy(4.0, 5)
    assert is_healthy(HEARTBEAT_MAX_AGE_SECONDS, 5)


def test_a_stale_or_missing_heartbeat_is_not():
    assert not is_healthy(HEARTBEAT_MAX_AGE_SECONDS + 1, 5)
    assert not is_healthy(None, 5)


def test_a_slow_poll_interval_allows_older_heartbeats():
    assert max_age(60) == 3 * 60 + 10
    assert is_healthy(150, 60)


def test_a_database_error_is_unhealthy_not_a_crash(monkeypatch, capsys):
    def boom(instance):
        raise RuntimeError("connection refused")

    monkeypatch.setattr(healthcheck.db, "heartbeat_age_seconds", boom)
    assert healthcheck.main() == 1
    assert "connection refused" in capsys.readouterr().err


def test_main_reports_the_heartbeat(monkeypatch):
    monkeypatch.setattr(healthcheck.db, "heartbeat_age_seconds", lambda instance: 3.0)
    assert healthcheck.main() == 0
    monkeypatch.setattr(healthcheck.db, "heartbeat_age_seconds", lambda instance: None)
    assert healthcheck.main() == 1
