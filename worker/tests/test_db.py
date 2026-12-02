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

    def test_first_pass_jobs_go_ahead_of_the_backlog(self, conn):
        """ADR 0021: a new player's first pass runs before an older player's analysis backlog."""
        veteran = _user(conn)
        newcomer = _user(conn)
        backlog = [_job(conn, veteran, created=f"now() - interval '{10 - i} minutes'") for i in range(2)]
        first = _job(conn, newcomer, created="now() - interval '1 minute'", priority=1)

        order = [str(db.claim_job("w")["id"]) for _ in range(3)]

        assert order == [first, *backlog]

    def test_first_pass_does_not_beat_a_requested_review(self, conn):
        uid = _user(conn)
        _job(conn, uid, "analyze_game", priority=1)
        review = _job(conn, uid, "review_game", created="now() - interval '1 minute'")

        assert str(db.claim_job("w")["id"]) == review

    def test_players_take_turns_among_first_pass_jobs(self, conn):
        a = _user(conn)
        b = _user(conn)
        a_jobs = [_job(conn, a, created=f"now() - interval '{10 - i} minutes'", priority=1) for i in range(2)]
        b_job = _job(conn, b, created="now() - interval '1 minute'", priority=1)

        order = [str(db.claim_job("w")["id"]) for _ in range(3)]

        assert order == [a_jobs[0], b_job, a_jobs[1]]

    def test_coach_answers_go_before_requested_reviews(self, conn):
        """ADR 0022: a player is waiting on the coach panel."""
        uid = _user(conn)
        _job(conn, uid, "review_game", created="now() - interval '5 minutes'")
        answer = _job(conn, uid, "coach_answer", created="now() - interval '1 minute'")

        assert str(db.claim_job("w")["id"]) == answer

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

    def test_failed_reanalysis_can_keep_the_game_done(self, conn):
        """ADR 0021: a re-analysis that fails leaves the game showing its current run."""
        gid = _game(conn, _user(conn))
        good = self._run(gid)
        db.complete_analysis_run(good, gid)
        bad = self._run(gid)

        db.fail_analysis_run(bad, gid, mark_game_failed=False)

        game = conn.execute("SELECT current_run_id, analysis_status FROM games WHERE id = %s", (gid,)).fetchone()
        assert (str(game["current_run_id"]), game["analysis_status"]) == (good, "done")
        assert conn.execute("SELECT status FROM analysis_runs WHERE id = %s", (bad,)).fetchone()["status"] == "failed"

    def test_requeue_puzzles_adds_one_job_after_the_first_finished(self, conn):
        uid = _user(conn)
        gid = _game(conn, uid)
        _job(conn, uid, "generate_puzzles", game_id=gid, status="done")

        db.requeue_puzzles(uid, gid)
        db.requeue_puzzles(uid, gid)  # one is pending now: no second

        kinds = conn.execute(
            "SELECT status FROM analysis_jobs WHERE game_id = %s AND kind = 'generate_puzzles' ORDER BY status", (gid,)
        ).fetchall()
        assert [r["status"] for r in kinds] == ["done", "pending"]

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

    def _insert(self, gid: str, text: str, job_id: str | None = None) -> None:
        db.insert_review(game_id=gid, run_id=None, model="m", prompt_version="v3", facts_json={},
                         review_json={"summary": text}, review_text=text, validation_status="ok", job_id=job_id)

    def _rows(self, conn, gid: str):
        return conn.execute(
            "SELECT revision, review_text, job_id::text AS job_id FROM game_reviews WHERE game_id = %s ORDER BY revision",
            (gid,),
        ).fetchall()

    def test_a_real_review_after_an_empty_outage_row_is_a_new_revision(self, conn):
        """F26 rows stay as history (ADR 0020); the real review is the next revision and counts."""
        gid = _game(conn, _user(conn))
        self._review(conn, gid, "{}")

        self._insert(gid, "real")

        assert [(r["revision"], r["review_text"]) for r in self._rows(conn, gid)] == [(1, None), (2, "real")]
        assert db.review_exists(gid, "m", "v3") is True

    def test_regenerating_keeps_the_earlier_review(self, conn):
        """A10 / AGENTS rule 11: a regenerated review is a new revision, never an overwrite."""
        uid = _user(conn)
        gid = _game(conn, uid)
        self._insert(gid, "first", job_id=_job(conn, uid, "review_game", game_id=gid))
        self._insert(gid, "second", job_id=_job(conn, uid, "review_game", game_id=gid))

        assert [(r["revision"], r["review_text"]) for r in self._rows(conn, gid)] == [(1, "first"), (2, "second")]

    def test_a_retried_job_writes_its_review_once(self, conn):
        """Handlers must be idempotent (AGENTS 3.2): the job's own row is found and kept."""
        uid = _user(conn)
        gid = _game(conn, uid)
        jid = _job(conn, uid, "review_game", game_id=gid)
        assert db.review_exists_for_job(jid) is False

        self._insert(gid, "once", job_id=jid)
        self._insert(gid, "again", job_id=jid)

        assert [(r["revision"], r["review_text"], r["job_id"]) for r in self._rows(conn, gid)] == [(1, "once", jid)]
        assert db.review_exists_for_job(jid) is True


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



class TestRatingBands:
    """ADR 0018: users.rating_band is the median rating of recent rated rapid games."""

    def _rated(self, c, uid, rating, time_class, days_ago=1):
        gid = str(uuid.uuid4())
        c.execute(
            """INSERT INTO games (id, user_id, external_id, pgn, user_rating, time_class, played_at)
               VALUES (%s, %s, %s, '*', %s, %s, now() - make_interval(days => %s))""",
            (gid, uid, gid, rating, time_class, days_ago),
        )

    def _band(self, c, uid):
        return c.execute("SELECT rating_band FROM users WHERE id = %s", (uid,)).fetchone()["rating_band"]

    def test_rapid_median_else_any_median_else_untouched(self, conn):
        rapid, bullet_only, no_games = _user(conn), _user(conn), _user(conn)
        for r in (900, 1000, 1100):
            self._rated(conn, rapid, r, "rapid")
        self._rated(conn, rapid, 300, "bullet")
        for r in (400, 500, 600):
            self._rated(conn, bullet_only, r, "bullet")

        assert db.refresh_rating_bands() == 2
        assert (self._band(conn, rapid), self._band(conn, bullet_only), self._band(conn, no_games)) == (1000, 500, None)
        assert db.refresh_rating_bands() == 0  # unchanged values are not rewritten

    def test_only_the_latest_games_count(self, conn):
        uid = _user(conn)
        for i in range(db.RATING_BAND_SAMPLE_GAMES):
            self._rated(conn, uid, 1500, "rapid", days_ago=i + 1)
        for _ in range(10):
            self._rated(conn, uid, 400, "rapid", days_ago=1000)
        db.refresh_rating_bands()
        assert self._band(conn, uid) == 1500


class TestRederivation:
    """ADR 0018: a re-derived run is new and versioned; the source run and its mistakes are kept."""

    FEN = "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1"
    FEN_B = "8/8/4k3/8/8/3K4/4P3/8 b - - 1 1"

    def _old_analysis(self, c, user_rating):
        """A game analyzed by classifier 5: the user's 12-point loss stored as a mistake."""
        from worker.winprob import centipawns_to_win_pct

        uid = _user(c)
        gid = str(uuid.uuid4())
        c.execute(
            """INSERT INTO games (id, user_id, external_id, pgn, user_color, user_rating, time_control)
               VALUES (%s, %s, %s, '*', 'white', %s, '600')""",
            (gid, uid, gid, user_rating),
        )
        run = db.create_analysis_run(gid, "Stockfish 17.1", "17.1", 14, 3, "5")
        drop = next(x for x in range(0, 5000) if 50.0 - centipawns_to_win_pct(-x) >= 12.0)
        mv = db.insert_move(game_id=gid, ply=21, color="white", san="Kd3", uci="e3d3", fen_before=self.FEN,
                            fen_after=self.FEN_B, clock_ms=None, time_spent_ms=None)
        db.insert_move_eval(run_id=run, move_id=mv, eval_before_cp=0, eval_after_cp=-drop, mate_before=None,
                            mate_after=None, best_uci="e3f3", best_eval_cp=0, second_best_eval_cp=-10,
                            pv_json=[{"moves": ["e3f3"]}], win_pct_before=50.0, win_pct_after=38.0,
                            win_pct_loss=12.0, classification="mistake")
        db.insert_mistake(game_id=gid, user_id=uid, move_eval_id=db.get_move_eval_id(run, mv), kind="mistake",
                          mistake_type="other", tags=[], phase="endgame", severity=12.0, material_swing_cp=drop)
        db.complete_analysis_run(run, gid)
        return gid, run

    def _snapshot(self, c, run):
        return c.execute(
            """SELECT r.status, r.classifier_version, r.rating_band, e.classification, e.win_pct_loss,
                      k.kind, k.type, k.severity
               FROM analysis_runs r JOIN move_evals e ON e.run_id = r.id
               LEFT JOIN mistakes k ON k.move_eval_id = e.id WHERE r.id = %s""",
            (run,),
        ).fetchall()

    def test_rederivation_adds_a_versioned_run_and_keeps_the_old_rows(self, conn):
        from worker import derive
        from worker.classify import CLASSIFIER_VERSION

        gid, old = self._old_analysis(conn, user_rating=500)
        before = self._snapshot(conn, old)

        new = derive.rederive_game(gid)

        assert new is not None and new != old
        assert self._snapshot(conn, old) == before  # history untouched (AGENTS rule 11)
        run = conn.execute("SELECT * FROM analysis_runs WHERE id = %s", (new,)).fetchone()
        assert (run["status"], run["classifier_version"], run["rating_band"], str(run["derived_from_run_id"])) == (
            "done", CLASSIFIER_VERSION, 0, old)
        assert (run["engine_name"], run["depth"], run["multipv"]) == ("Stockfish 17.1", 14, 3)
        assert str(conn.execute("SELECT current_run_id FROM games WHERE id = %s", (gid,)).fetchone()["current_run_id"]) == new
        new_rows = self._snapshot(conn, new)
        assert [(r["classification"], r["kind"]) for r in new_rows] == [("inaccuracy", "mistake")]
        assert new_rows[0]["severity"] == pytest.approx(12.0, abs=0.5)
        pv = conn.execute("SELECT pv_json FROM move_evals WHERE run_id = %s", (new,)).fetchone()["pv_json"]
        assert pv == [{"moves": ["e3f3"]}]
        assert conn.execute("SELECT count(*) AS n FROM mistakes WHERE game_id = %s", (gid,)).fetchone()["n"] == 2

    def test_rederivation_is_idempotent(self, conn):
        from worker import derive
        from worker.classify import CLASSIFIER_VERSION

        gid, _ = self._old_analysis(conn, user_rating=1700)
        assert db.fetch_games_to_rederive(CLASSIFIER_VERSION, 10) == [gid]
        assert derive.rederive_game(gid) is not None

        assert derive.rederive_game(gid) is None
        assert db.fetch_games_to_rederive(CLASSIFIER_VERSION, 10) == []
        assert conn.execute("SELECT count(*) AS n FROM analysis_runs WHERE game_id = %s", (gid,)).fetchone()["n"] == 2

    def test_excluded_games_are_not_fetched(self, conn):
        from worker.classify import CLASSIFIER_VERSION

        gid, _ = self._old_analysis(conn, user_rating=1700)
        assert db.fetch_games_to_rederive(CLASSIFIER_VERSION, 10, [gid]) == []

    def test_nothing_is_written_when_a_newer_run_became_current(self, conn):
        gid, old = self._old_analysis(conn, user_rating=500)
        newer = db.create_analysis_run(gid, "Stockfish 17.1", "17.1", 14, 3, "6")
        db.complete_analysis_run(newer, gid)
        run = {"engine_name": "x", "engine_version": "", "depth": 1, "multipv": 1, "classifier_version": "6",
               "rating_band": 0}

        assert db.write_derived_run(gid, old, run, [], []) is None

        assert conn.execute("SELECT count(*) AS n FROM analysis_runs WHERE game_id = %s", (gid,)).fetchone()["n"] == 2
        assert str(conn.execute("SELECT current_run_id FROM games WHERE id = %s", (gid,)).fetchone()["current_run_id"]) == newer


class TestCoach:
    """ADR 0022: the coach's context queries and its one-answer-per-question insert."""

    def _account(self, c) -> str:
        aid = str(uuid.uuid4())
        c.execute("INSERT INTO accounts (id, email, password_hash, display_name) VALUES (%s, %s, 'x', 'a')", (aid, f"{aid}@t"))
        return aid

    def _analyzed(self, c, uid: str) -> tuple[str, dict[int, str]]:
        """A game with plies 1 and 2 in its current run; ply 2 is a mistake. Returns eval ids."""
        gid = _game(c, uid)
        run = db.create_analysis_run(game_id=gid, engine_name="SF", engine_version="17", depth=14, multipv=3, classifier_version="7")
        evals = {}
        for ply, san, uci in ((1, "e4", "e2e4"), (2, "f6", "f7f6")):
            mid = str(uuid.uuid4())
            c.execute(
                "INSERT INTO moves (id, game_id, ply, color, san, uci, fen_before, fen_after) VALUES (%s,%s,%s,%s,%s,%s,'b','a')",
                (mid, gid, ply, "white" if ply % 2 else "black", san, uci),
            )
            eid = str(uuid.uuid4())
            c.execute(
                """INSERT INTO move_evals (id, run_id, move_id, classification, win_pct_before, win_pct_after, win_pct_loss, best_uci, pv_json)
                   VALUES (%s,%s,%s,%s,50,40,10,'e7e5','[{"moves": ["e7e5", "g1f3"]}]'::jsonb)""",
                (eid, run, mid, "mistake" if ply == 2 else "best"),
            )
            evals[ply] = eid
        c.execute(
            "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type, phase, severity) VALUES (%s,%s,%s,'mistake','hanging_piece','opening',10)",
            (gid, uid, evals[2]),
        )
        db.complete_analysis_run(run, gid)
        return gid, evals

    def _question(self, c, aid: str, gid: str, ply: int, body: str = "Why?", at: str = "now()") -> tuple[str, str]:
        tid = c.execute(
            "INSERT INTO coach_threads (account_id, game_id, ply) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING RETURNING id", (aid, gid, ply)
        ).fetchone()
        tid = str(tid["id"]) if tid else str(c.execute(
            "SELECT id FROM coach_threads WHERE account_id = %s AND game_id = %s AND ply = %s", (aid, gid, ply)
        ).fetchone()["id"])
        mid = c.execute(
            f"INSERT INTO coach_messages (thread_id, role, body, created_at) VALUES (%s,'user',%s,{at}) RETURNING id", (tid, body)
        ).fetchone()["id"]
        return tid, str(mid)

    def test_move_context_has_the_move_the_next_one_and_the_mistake(self, conn):
        uid = _user(conn)
        gid, _ = self._analyzed(conn, uid)

        ctx = db.get_move_context(gid, 2)
        assert ctx["move"]["san"] == "f6" and ctx["move"]["mistake_type"] == "hanging_piece"
        assert ctx["move"]["pv_json"][0]["moves"] == ["e7e5", "g1f3"]
        assert ctx["next"] is None  # no ply 3
        assert db.get_move_context(gid, 1)["next"]["ply"] == 2
        assert db.get_move_context(gid, 9) is None

    def test_puzzle_context_includes_its_source_move(self, conn):
        uid = _user(conn)
        gid, evals = self._analyzed(conn, uid)
        mistake = conn.execute("SELECT id FROM mistakes WHERE move_eval_id = %s", (evals[2],)).fetchone()["id"]
        pid = conn.execute(
            """INSERT INTO puzzles (user_id, source_mistake_id, fen, side_to_move, solution_uci)
               VALUES (%s,%s,'fen','black','["e7e5"]'::jsonb) RETURNING id""",
            (uid, mistake),
        ).fetchone()["id"]

        ctx = db.get_puzzle_context(str(pid))
        assert (ctx["source_san"], ctx["solution_uci"], ctx["source_win_pct_loss"]) == ("f6", ["e7e5"], 10)

    def test_a_question_gets_one_answer(self, conn):
        uid = _user(conn)
        gid, _ = self._analyzed(conn, uid)
        tid, qid = self._question(conn, self._account(conn), gid, 2)
        assert db.get_coach_question(qid)["ply"] == 2
        assert not db.coach_answer_exists(qid)

        for body in ("first", "second"):
            db.insert_coach_answer(qid, tid, body, {"f": 1}, "m", "c1", "ok", None)

        rows = conn.execute("SELECT body, facts_json FROM coach_messages WHERE reply_to = %s", (qid,)).fetchall()
        assert [(r["body"], r["facts_json"]) for r in rows] == [("first", {"f": 1})]
        assert db.coach_answer_exists(qid)

    def test_history_is_the_last_messages_before_the_question_oldest_first(self, conn):
        uid = _user(conn)
        gid, _ = self._analyzed(conn, uid)
        aid = self._account(conn)
        tid, q1 = self._question(conn, aid, gid, 2, "one", "now() - interval '3 minutes'")
        db.insert_coach_answer(q1, tid, "answer one", {}, "m", "c1", "ok", None)
        conn.execute("UPDATE coach_messages SET created_at = now() - interval '2 minutes' WHERE reply_to = %s", (q1,))
        _, q2 = self._question(conn, aid, gid, 2, "two", "now() - interval '1 minute'")
        question = db.get_coach_question(q2)

        history = db.fetch_coach_history(tid, question["created_at"], 6)
        assert [(h["role"], h["body"]) for h in history] == [("user", "one"), ("coach", "answer one")]
        assert [h["body"] for h in db.fetch_coach_history(tid, question["created_at"], 1)] == ["answer one"]

    def test_a_thread_has_exactly_one_context(self, conn):
        uid = _user(conn)
        gid, _ = self._analyzed(conn, uid)
        with pytest.raises(psycopg.errors.CheckViolation):
            conn.execute("INSERT INTO coach_threads (account_id, game_id) VALUES (%s, %s)", (self._account(conn), gid))


class TestRetireStalePuzzles:
    """ADR 0025: a puzzle whose move is no longer a mistake in its game's current run is retired."""

    def _run(self, c, gid: str, uid: str, mistake: bool, move_id: str) -> str:
        run = db.create_analysis_run(game_id=gid, engine_name="SF", engine_version="17", depth=14, multipv=3, classifier_version="7")
        eid = str(uuid.uuid4())
        c.execute(
            "INSERT INTO move_evals (id, run_id, move_id, classification) VALUES (%s,%s,%s,%s)",
            (eid, run, move_id, "mistake" if mistake else "good"),
        )
        if mistake:
            c.execute(
                "INSERT INTO mistakes (game_id, user_id, move_eval_id, kind, type) VALUES (%s,%s,%s,'mistake','hanging_piece')",
                (gid, uid, eid),
            )
        db.complete_analysis_run(run, gid)
        return eid

    def _puzzle_from_first_run(self, c, uid: str, still_a_mistake: bool) -> tuple[str, str]:
        """A game whose first run made a puzzle; its second (current) run may or may not agree."""
        gid = _game(c, uid)
        move_id = str(uuid.uuid4())
        c.execute(
            "INSERT INTO moves (id, game_id, ply, color, san, uci, fen_before, fen_after) VALUES (%s,%s,1,'white','e4','e2e4','b','a')",
            (move_id, gid),
        )
        first = self._run(c, gid, uid, True, move_id)
        mistake_id = c.execute("SELECT id FROM mistakes WHERE move_eval_id = %s", (first,)).fetchone()["id"]
        pid = c.execute(
            "INSERT INTO puzzles (user_id, source_mistake_id, fen, side_to_move) VALUES (%s,%s,%s,'white') RETURNING id",
            (uid, mistake_id, gid),
        ).fetchone()["id"]
        self._run(c, gid, uid, still_a_mistake, move_id)
        return gid, str(pid)

    def test_only_puzzles_whose_move_is_no_longer_a_mistake_are_retired(self, conn):
        uid = _user(conn)
        _, stale = self._puzzle_from_first_run(conn, uid, still_a_mistake=False)
        _, kept = self._puzzle_from_first_run(conn, uid, still_a_mistake=True)

        assert db.retire_stale_puzzles("7") == 1

        rows = {str(r["id"]): r for r in conn.execute("SELECT * FROM puzzles WHERE id IN (%s, %s)", (stale, kept))}
        assert rows[stale]["active"] is False
        assert rows[stale]["retired_classifier_version"] == "7" and rows[stale]["retired_at"] is not None
        assert rows[kept]["active"] is True and rows[kept]["retired_at"] is None
        assert db.retire_stale_puzzles("7") == 0  # idempotent; the row is kept

    def test_retiring_for_one_game_leaves_other_games_alone(self, conn):
        uid = _user(conn)
        g1, p1 = self._puzzle_from_first_run(conn, uid, still_a_mistake=False)
        _, p2 = self._puzzle_from_first_run(conn, uid, still_a_mistake=False)

        assert db.retire_stale_puzzles("7", g1) == 1

        active = {str(r["id"]): r["active"] for r in conn.execute("SELECT id, active FROM puzzles WHERE id IN (%s, %s)", (p1, p2))}
        assert active == {p1: False, p2: True}


def test_heartbeat_age_is_per_instance(conn):
    assert db.heartbeat_age_seconds("worker-a") is None
    db.upsert_heartbeat("worker-a", {})
    age = db.heartbeat_age_seconds("worker-a")
    assert age is not None and 0 <= age < 5
    assert db.heartbeat_age_seconds("worker-b") is None
    conn.execute("UPDATE service_heartbeats SET last_seen = now() - interval '5 minutes' WHERE instance = 'worker-a'")
    assert db.heartbeat_age_seconds("worker-a") > 290
