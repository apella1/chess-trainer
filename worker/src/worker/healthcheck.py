"""
Container healthcheck for the worker (`python -m worker.healthcheck`, docker-compose.yml).

The heartbeat thread writes this instance's `service_heartbeats` row every WORKER_POLL_SECONDS,
plus up to 8 s of AI model server checks. The worker is healthy while that row is fresh: the process runs
and can reach the database. A long analysis or review does not block the heartbeat thread.
"""

import sys

from worker import db
from worker.config import settings
from worker.main import get_instance_id

# The heartbeat may be this old before the worker counts as unhealthy: a few missed beats.
HEARTBEAT_MAX_AGE_SECONDS = 60
HEARTBEAT_MISSED_BEATS = 3


def max_age(poll_seconds: float) -> float:
    """The oldest acceptable heartbeat for a given poll interval."""
    return max(HEARTBEAT_MAX_AGE_SECONDS, HEARTBEAT_MISSED_BEATS * poll_seconds + 10)


def is_healthy(age_seconds: float | None, poll_seconds: float) -> bool:
    return age_seconds is not None and age_seconds <= max_age(poll_seconds)


def main() -> int:
    try:
        age = db.heartbeat_age_seconds(get_instance_id())
    except Exception as exc:  # no database, no schema yet: unhealthy, never a crash
        print(f"unhealthy: {exc}", file=sys.stderr)
        return 1
    if is_healthy(age, settings.worker_poll_seconds):
        print(f"healthy: heartbeat {age:.0f} s old")
        return 0
    print(f"unhealthy: heartbeat {'missing' if age is None else f'{age:.0f} s old'}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
