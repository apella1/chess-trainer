"""
Worker SQL against a real, throwaway Postgres (testing_strategy.md "DB integration tests").

Run with `make test-worker-db`, which starts a disposable postgres:16 on tmpfs and sets
TEST_DB_URL. Skipped when TEST_DB_URL is unset.

Safety (AGENTS rule 11): the fixture refuses any database whose name does not start with
TEST_DB_PREFIX, so the live chess_trainer database can never be used. Each test runs in its own
fresh database cloned from a migrated template, so no test ever deletes or truncates anything.

The schema comes from the Flyway SQL files applied in version order (plain SQL, no Flyway).
"""

import os
import re
import time
import uuid
from pathlib import Path

import psycopg
import pytest
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from worker import db

pytestmark = pytest.mark.db

TEST_DB_PREFIX = "chess_trainer_test"
TEMPLATE_DB = f"{TEST_DB_PREFIX}_template"


def _migrations_dir() -> Path:
    env = os.environ.get("MIGRATIONS_DIR")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[2] / "api" / "src" / "main" / "resources" / "db" / "migration"


def _migrations() -> list[Path]:
    files = [p for p in _migrations_dir().glob("V*__*.sql")]
    return sorted(files, key=lambda p: int(re.match(r"V(\d+)__", p.name).group(1)))


def _with_db(url: str, dbname: str) -> str:
    params = conninfo_to_dict(url)
    params["dbname"] = dbname
    return make_conninfo(**params)


@pytest.fixture(scope="session")
def admin_url():
    url = os.environ.get("TEST_DB_URL")
    if not url:
        pytest.skip("TEST_DB_URL not set (run make test-worker-db)")
    dbname = conninfo_to_dict(url).get("dbname", "")
    if not dbname.startswith(TEST_DB_PREFIX):
        pytest.fail(f"refusing to run DB tests against database {dbname!r}: name must start with {TEST_DB_PREFIX!r}")

    deadline = time.monotonic() + 60
    while True:
        try:
            with psycopg.connect(url, connect_timeout=2):
                break
        except psycopg.OperationalError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.5)

    with psycopg.connect(url, autocommit=True) as conn:
        exists = conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (TEMPLATE_DB,)).fetchone()
        if not exists:
            conn.execute(f'CREATE DATABASE "{TEMPLATE_DB}"')
            with psycopg.connect(_with_db(url, TEMPLATE_DB), autocommit=True) as tconn:
                for migration in _migrations():
                    tconn.execute(migration.read_text())
    return url


@pytest.fixture
def conn(admin_url, monkeypatch):
    """A fresh migrated database for this test; the worker's db module is pointed at it."""
    name = f"{TEST_DB_PREFIX}_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}" TEMPLATE "{TEMPLATE_DB}"')
    url = _with_db(admin_url, name)
    pool = ConnectionPool(url, min_size=1, max_size=3, kwargs={"row_factory": dict_row}, open=True)
    monkeypatch.setattr(db, "get_pool", lambda: pool)
    with psycopg.connect(url, autocommit=True, row_factory=dict_row) as c:
        yield c
    pool.close()


def _user(c) -> str:
    uid = str(uuid.uuid4())
    c.execute("INSERT INTO users (id, chesscom_username, display_name) VALUES (%s, %s, %s)", (uid, uid, uid))
    return uid


def _game(c, uid: str) -> str:
    gid = str(uuid.uuid4())
    c.execute(
        "INSERT INTO games (id, user_id, external_id, pgn, user_color) VALUES (%s, %s, %s, '*', 'white')",
        (gid, uid, gid),
    )
    return gid


def _job(c, uid: str, kind: str = "analyze_game", created: str = "now()", **cols) -> str:
    jid = str(uuid.uuid4())
    if kind == "review_game" and "payload" not in cols:
        cols["payload"] = '{"on_demand": true}'  # as the API queues them (ADR 0014)
    extra = "".join(f", {k}" for k in cols)
    vals = "".join(", %s" for _ in cols)
    c.execute(
        f"INSERT INTO analysis_jobs (id, user_id, kind, created_at{extra}) VALUES (%s, %s, %s, {created}{vals})",
        (jid, uid, kind, *cols.values()),
    )
    return jid


def _job_row(c, jid: str) -> dict:
    return c.execute("SELECT * FROM analysis_jobs WHERE id = %s", (jid,)).fetchone()


class TestClaim:
    def test_claim_marks_the_job_running(self, conn):
        uid = _user(conn)
        jid = _job(conn, uid)

        job = db.claim_job("worker-a")

        assert str(job["id"]) == jid
        row = _job_row(conn, jid)
        assert (row["status"], row["locked_by"], row["attempts"]) == ("running", "worker-a", 1)
        assert row["started_at"] is not None and row["locked_at"] is not None
        assert db.claim_job("worker-a") is None

    def test_delayed_retry_is_not_claimed_until_due(self, conn):
        """F18: a job whose created_at is in the future (retry delay) is not claimable yet."""
        uid = _user(conn)
        jid = _job(conn, uid, created="now() + interval '5 minutes'")

        assert db.claim_job("w") is None

        conn.execute("UPDATE analysis_jobs SET created_at = now() - interval '1 second' WHERE id = %s", (jid,))
        assert str(db.claim_job("w")["id"]) == jid

    def test_exhausted_jobs_are_not_claimed(self, conn):
        uid = _user(conn)
        _job(conn, uid, attempts=3, max_attempts=3)
        assert db.claim_job("w") is None

    def test_order_is_requested_reviews_then_puzzles_then_analysis(self, conn):
        uid = _user(conn)
        analyze = _job(conn, uid, "analyze_game", created="now() - interval '3 minutes'")
        puzzles = _job(conn, uid, "generate_puzzles", created="now() - interval '2 minutes'")
        review = _job(conn, uid, "review_game", created="now() - interval '1 minute'")

        order = [str(db.claim_job("w")["id"]) for _ in range(3)]

        assert order == [review, puzzles, analyze]

    def test_players_take_turns_within_a_kind(self, conn):
        """ADR 0017: a bulk backlog from one player does not starve another player's game."""
        bulk = _user(conn)
        single = _user(conn)
        bulk_jobs = [_job(conn, bulk, created=f"now() - interval '{10 - i} minutes'") for i in range(3)]
        lone = _job(conn, single, created="now() - interval '1 minute'")

        order = [str(db.claim_job("w")["id"]) for _ in range(4)]

        assert order == [bulk_jobs[0], lone, bulk_jobs[1], bulk_jobs[2]]

    def test_kind_priority_still_beats_turns(self, conn):
        a = _user(conn)
        b = _user(conn)
        _job(conn, a, "analyze_game", created="now() - interval '9 minutes'")
        puzzles = _job(conn, b, "generate_puzzles", created="now() - interval '1 minute'")

        assert str(db.claim_job("w")["id"]) == puzzles

    def test_requested_reviews_run_oldest_first(self, conn):
        uid = _user(conn)
        oldest = _job(conn, uid, "review_game", created="now() - interval '5 minutes'")
        _job(conn, uid, "review_game", created="now() - interval '1 minute'")

        assert str(db.claim_job("w")["id"]) == oldest

    @pytest.mark.parametrize("payload", ['{}', '{"regenerate": true}', '{"on_demand": false}'])
    def test_reviews_not_requested_on_demand_are_never_claimed(self, conn, payload):
        """ADR 0014: review jobs queued automatically before on-demand reviews are ignored."""
        uid = _user(conn)
        _job(conn, uid, "review_game", payload=payload)
        assert db.claim_job("w") is None

    def test_a_locked_job_is_skipped_not_waited_for(self, conn, admin_url):
        """SKIP LOCKED: a row locked by another transaction is skipped; the next job is claimed."""
        uid = _user(conn)
        first = _job(conn, uid, created="now() - interval '2 minutes'")
        second = _job(conn, uid, created="now() - interval '1 minute'")

        dbname = conninfo_to_dict(conn.info.dsn)["dbname"]
        with psycopg.connect(_with_db(admin_url, dbname)) as other:
            other.execute("SELECT 1 FROM analysis_jobs WHERE id = %s FOR UPDATE", (first,))
            claimed = db.claim_job("w")
            other.rollback()

        assert str(claimed["id"]) == second


class TestRetryAndReaper:
    def test_fail_with_retry_delays_the_job(self, conn):
        uid = _user(conn)
        jid = _job(conn, uid)
        db.claim_job("w")

        db.fail_job(jid, "boom", retry_after_seconds=300)

        row = _job_row(conn, jid)
        assert (row["status"], row["last_error"], row["locked_by"]) == ("pending", "boom", None)
        delay = conn.execute("SELECT created_at - now() AS d FROM analysis_jobs WHERE id = %s", (jid,)).fetchone()["d"]
        assert 290 <= delay.total_seconds() <= 300
        assert db.claim_job("w") is None

    def test_fail_without_retry_is_final(self, conn):
        uid = _user(conn)
        jid = _job(conn, uid)
        db.claim_job("w")

        db.fail_job(jid, "no handler")

        row = _job_row(conn, jid)
        assert row["status"] == "failed" and row["finished_at"] is not None

    def test_complete_job(self, conn):
        uid = _user(conn)
        jid = _job(conn, uid)
        db.claim_job("w")

        db.complete_job(jid)

        row = _job_row(conn, jid)
        assert row["status"] == "done" and row["finished_at"] is not None

    def test_reaper_resets_only_stale_running_jobs(self, conn):
        uid = _user(conn)
        stale = _job(conn, uid, status="running", locked_by="dead")
        fresh = _job(conn, uid, status="running", locked_by="alive")
        conn.execute("UPDATE analysis_jobs SET locked_at = now() - interval '20 minutes' WHERE id = %s", (stale,))
        conn.execute("UPDATE analysis_jobs SET locked_at = now() - interval '1 minute' WHERE id = %s", (fresh,))

        assert db.reset_stale_jobs(stale_after_minutes=15) == 1

        assert (_job_row(conn, stale)["status"], _job_row(conn, stale)["locked_by"]) == ("pending", None)
        assert _job_row(conn, fresh)["status"] == "running"


class TestAnalysisRuns:
    """V12 run lifecycle (F9/F20) against the real schema."""

    def _run(self, gid: str) -> str:
        return db.create_analysis_run(
            game_id=gid, engine_name="Stockfish", engine_version="17.1", depth=14, multipv=3, classifier_version="3"
        )

    def test_completing_a_run_makes_it_current(self, conn):
        gid = _game(conn, _user(conn))
        run = self._run(gid)

        db.complete_analysis_run(run, gid)

        game = conn.execute("SELECT current_run_id, analysis_status FROM games WHERE id = %s", (gid,)).fetchone()
        assert (str(game["current_run_id"]), game["analysis_status"]) == (run, "done")
        assert db.get_current_run(gid)["classifier_version"] == "3"

    def test_failed_reanalysis_keeps_the_previous_current_run(self, conn):
        gid = _game(conn, _user(conn))
        good = self._run(gid)
        db.complete_analysis_run(good, gid)
        bad = self._run(gid)

        db.fail_analysis_run(bad, gid)

        game = conn.execute("SELECT current_run_id, analysis_status FROM games WHERE id = %s", (gid,)).fetchone()
        assert (str(game["current_run_id"]), game["analysis_status"]) == (good, "failed")
        statuses = {str(r["id"]): r["status"] for r in conn.execute("SELECT id, status FROM analysis_runs").fetchall()}
        assert statuses == {good: "done", bad: "failed"}

    def test_unfinished_runs_are_marked_failed_not_deleted(self, conn):
        gid = _game(conn, _user(conn))
        crashed = self._run(gid)

        assert db.fail_unfinished_runs(gid) == 1

        assert conn.execute("SELECT status FROM analysis_runs WHERE id = %s", (crashed,)).fetchone()["status"] == "failed"

    def test_moves_are_shared_across_runs(self, conn):
        gid = _game(conn, _user(conn))
        args = dict(game_id=gid, ply=1, color="white", san="e4", uci="e2e4", fen_before="a", fen_after="b",
                    clock_ms=600_000, time_spent_ms=None)

        first = db.insert_move(**args)
        second = db.insert_move(**args)

        assert first == second
        assert conn.execute("SELECT count(*) AS n FROM moves WHERE game_id = %s", (gid,)).fetchone()["n"] == 1


class TestReviews:
    def _review(self, conn, gid: str, review_json: str | None) -> None:
        conn.execute(
            """INSERT INTO game_reviews (game_id, model, prompt_version, facts_json, review_json, validation_status)
               VALUES (%s, 'm', 'v3', '{}'::jsonb, %s::jsonb, 'flagged')""",
            (gid, review_json),
        )

    @pytest.mark.parametrize("empty", [None, "{}", "null"])
    def test_an_empty_outage_row_does_not_count_as_a_review(self, conn, empty):
        """F26: rows an Ollama outage left behind (no output) must not block a real review."""
        gid = _game(conn, _user(conn))
        self._review(conn, gid, empty)
        assert db.review_exists(gid, "m", "v3") is False

    def test_a_review_with_content_counts(self, conn):
        gid = _game(conn, _user(conn))
        self._review(conn, gid, '{"summary": "x"}')
        assert db.review_exists(gid, "m", "v3") is True

    def test_a_real_review_replaces_an_empty_outage_row(self, conn):
        """F26 remediation: the requeued review overwrites the empty row (unique per model/prompt)."""
        gid = _game(conn, _user(conn))
        self._review(conn, gid, "{}")

        db.insert_review(game_id=gid, run_id=None, model="m", prompt_version="v3", facts_json={},
                         review_json={"summary": "real"}, review_text="real", validation_status="ok")

        rows = conn.execute("SELECT review_json, validation_status FROM game_reviews WHERE game_id = %s", (gid,)).fetchall()
        assert [(r["review_json"], r["validation_status"]) for r in rows] == [({"summary": "real"}, "ok")]
        assert db.review_exists(gid, "m", "v3") is True


class TestDifficultyBackfill:
    """ADR 0015: the backfill selects only puzzles not on the current version and records it."""

    def _puzzle(self, c, uid, version=None, prior=None):
        pid = str(uuid.uuid4())
        c.execute(
            "INSERT INTO puzzles (id, user_id, fen, side_to_move, solution_uci, themes, difficulty_est,"
            " difficulty_prior, difficulty_version)"
            " VALUES (%s, %s, %s, 'white', '[\"f3e5\"]', '[\"missed_capture\", \"blunder\"]', 1.0, %s, %s)",
            (pid, uid, f"fen-{pid}", prior, version),
        )
        return pid

    def test_only_puzzles_off_the_current_version_are_selected(self, conn):
        uid = _user(conn)
        never = self._puzzle(conn, uid)
        old = self._puzzle(conn, uid, version="0", prior=0.9)
        self._puzzle(conn, uid, version="1", prior=0.2)

        rows = db.fetch_puzzles_needing_difficulty("1", 10)

        assert {str(r["id"]) for r in rows} == {never, old}
        assert {r["first_move"] for r in rows} == {"f3e5"}
        assert {r["mistake_type"] for r in rows} == {"missed_capture"}

    def test_setting_priors_records_the_version_and_keeps_difficulty_est(self, conn):
        uid = _user(conn)
        pid = self._puzzle(conn, uid)

        db.set_difficulty_priors([(pid, 0.2)], "1")

        row = conn.execute(
            "SELECT difficulty_prior, difficulty_version, difficulty_est FROM puzzles WHERE id = %s", (pid,)
        ).fetchone()
        assert row == {"difficulty_prior": 0.2, "difficulty_version": "1", "difficulty_est": 1.0}
        assert db.fetch_puzzles_needing_difficulty("1", 10) == []


class TestJobRetention:
    """ADR 0016: retention deletes only old done jobs; pending, running and failed survive."""

    def _job_finished(self, c, uid, status, days_ago):
        from datetime import UTC, datetime, timedelta

        finished = datetime.now(UTC) - timedelta(days=days_ago)
        return _job(c, uid, status=status, finished_at=finished)

    def _ids(self, c):
        return {str(r["id"]) for r in c.execute("SELECT id FROM analysis_jobs").fetchall()}

    def test_only_done_jobs_past_the_window_are_deleted(self, conn):
        uid = _user(conn)
        old_done = self._job_finished(conn, uid, "done", 40)
        recent_done = self._job_finished(conn, uid, "done", 5)
        keep = [self._job_finished(conn, uid, s, 400) for s in ("pending", "running", "failed")]

        assert db.delete_old_done_jobs(30, 1000) == 1

        remaining = self._ids(conn)
        assert old_done not in remaining
        assert {recent_done, *keep} <= remaining

    def test_deletes_in_batches(self, conn):
        uid = _user(conn)
        for _ in range(3):
            self._job_finished(conn, uid, "done", 40)

        assert db.delete_old_done_jobs(30, 2) == 2
        assert db.delete_old_done_jobs(30, 2) == 1
        assert db.delete_old_done_jobs(30, 2) == 0

    def test_zero_days_turns_retention_off(self, conn):
        uid = _user(conn)
        job = self._job_finished(conn, uid, "done", 400)

        assert db.delete_old_done_jobs(0, 1000) == 0
        assert job in self._ids(conn)

