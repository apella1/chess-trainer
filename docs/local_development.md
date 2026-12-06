# Local Development

## Prerequisites

- Docker Desktop (with Compose v2)
- Make
- Ollama installed natively on the host (`brew install ollama` on macOS)
- At least one Ollama model pulled: `ollama pull qwen3:8b`

Everything is built and tested inside Docker. You do not need JDK, Python, Node, or Stockfish
installed on the host to run the app or its tests (ADR 0006).

## Ollama Connectivity

Ollama runs natively on the host, not in Docker. The worker container reaches it via
`host.docker.internal:11434`. This requires two things in `docker-compose.yml`:

1. **`extra_hosts` mapping** on the worker service:
   ```yaml
   extra_hosts:
     - "host.docker.internal:host-gateway"
   ```
   Without this, `host.docker.internal` may not resolve inside the container on all Docker
   platforms. If Ollama shows as `down` on the Status page but `ollama list` works on the
   host, this mapping is missing or not taking effect.

2. **`OLLAMA_URL` environment variable** defaults to
   `http://host.docker.internal:11434`. Override it in `.env` if your Ollama instance
   runs on a different address.

The worker checks two things independently and reports them in the heartbeat:
- `ollamaReachable`: Ollama server is up (`GET /api/version`)
- `ollamaModelReady`: the configured model is fully downloaded (`GET /api/tags`)

If the model is still downloading, the Status page shows an amber "downloading" badge
instead of a red "down" badge, so you know to wait rather than debug.

## Quick Start

```bash
cp .env.example .env          # fill in DB_PASSWORD at minimum
make up                        # docker compose up --build -d
make logs                      # tail all service logs
```

Open http://localhost:5176. The Status page should show all services green within ~30 seconds.

## Make Targets

| Target              | What it does                                                          |
|---------------------|-----------------------------------------------------------------------|
| `make up`           | `docker compose up --build -d` (development: Vite dev server, hot reload) |
| `make prod-up`      | `docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d`: nginx serves the built app (ADR 0031) |
| `make down`         | `docker compose down` (data is kept)                                  |
| `make logs`         | `docker compose logs -f`                                              |
| `make ps`           | `docker compose ps`                                                   |
| `make test`         | All tests in containers: `test-api`, `test-worker`, `test-worker-db`, `test-web`, `test-web-prod`, `test-scripts` |
| `make test-web-prod` | Builds the prod web image and checks it against a stub API in a throwaway network: headers, compression, caching, proxy, rate limit (`scripts/test_web_prod.sh`) |
| `make test-scripts` | Shell script tests in the `postgres:16` image: scheduled backups (`scripts/test_backup_loop.sh`) and that every declared dependency is in `THIRD_PARTY_NOTICES.md` (`scripts/test_check_notices.sh`, ADR 0029) |
| `make test-worker-db` | Worker DB tests against a throwaway Postgres on tmpfs (never the live database) |
| `make lint`         | All linters in containers: `lint-api`, `lint-worker`, `lint-web`      |
| `make test-local`   | All tests with host toolchains (needs JDK 25, uv, pnpm)               |
| `make lint-local`   | All linters with host toolchains                                      |
| `make backup`       | `pg_dump` the running database to `backups/`                          |
| `make llm-eval`     | `python -m worker.llm_eval` in a one-off worker container: fixed questions on `fixtures/llm_eval/cases.json` to the configured AI model, with the fact-check results (ADR 0043). `ARGS="--out /out/eval.json"` keeps every answer in `llm-eval-results/eval.json` (git-ignored). Needs the model; not part of `make test` |
| `make clean`        | **Destroys all data.** Refuses unless `CONFIRM=delete-all-data`; backs up first |

Migrations need no target: Flyway applies pending migrations when the API starts.

## Environment Variables

Copy `.env.example` to `.env` and fill in values. Never commit `.env`.

The `.env` file is loaded by Docker Compose automatically. Key variables:

| Variable             | Example value                           |
|----------------------|-----------------------------------------|
| DB_PASSWORD          | `changeme`                              |
| STOCKFISH_PATH       | `/usr/games/stockfish`                  |
| ANALYSIS_DEPTH       | `14`                                    |
| OLLAMA_MODEL         | `qwen3:8b`                              |
| CHESSCOM_USER_AGENT  | `ChessTrainer/1.0 contact@example.com`  |

## Service Ports

| Service  | Host port | Container port |
|----------|-----------|----------------|
| postgres | 5432      | 5432           |
| api      | 8084 (dev only) | 8084     |
| web      | 5176      | 5176           |

The worker exposes no port.

## Production Mode (ADR 0031)

`make prod-up` layers `docker-compose.prod.yml` on `docker-compose.yml`. It is the same project,
network, and database volume, so switching recreates only `web` and `api` and never touches data.

- `web` is the `prod` stage of `web/Dockerfile`: nginx (`web/nginx/`) serves the build on 5176
  with gzip, long caching for hashed assets, and security headers (CSP and others), and proxies
  `/api/` to the API. `/actuator` is not proxied.
- Sign-in and registration are rate limited per client address (10 a minute, burst 5), answered
  with `429` and the API's error body.
- The API has no host port, so nginx is the only way in. Reach it with
  `docker compose exec api curl -s localhost:8084/actuator/health`.
- To make it the default for `docker compose up` and `make up`, set
  `COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml` in `.env`. Remove it to go back to the
  dev server.
- No TLS, so the session cookie stays non-secure; HTTPS comes with public deployment (deferred).

## Hot Reload

- **Web**: Vite HMR is enabled in dev mode (`make up`). Edit files in `web/src/` and the browser
  updates immediately. Production mode (`make prod-up`) serves a build: rebuild to see changes.
- **API**: Spring DevTools is not included. Restart the api container after code changes:
  `docker compose restart api` (or `make up` to rebuild).
- **Worker**: Restart after code changes: `docker compose restart worker`.

## Running Tests

The canonical way (and the one that counts for phase sign-off) is containerized:

```bash
make test    # API (JUnit + Testcontainers), worker (pytest + Stockfish), web (Vitest)
make lint    # ktlint, ruff, eslint + tsc
```

How each one runs:
- **API:** Gradle runs in `eclipse-temurin:25-jdk`. The Docker socket is mounted so Testcontainers can
  start a throwaway Postgres next to it, and `TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal`
  lets the tests reach it. Gradle's cache lives in the `chess-trainer-gradle-cache` volume.
  `test --rerun` makes sure tests really run every time.
- **Worker:** uses the `test` stage of `worker/Dockerfile`: the same Python 3.12, Stockfish, and locked
  dependencies as the runtime image, plus pytest and ruff.
- **Web:** uses the `web/` image: eslint, `tsc -b`, and Vitest.

Faster host-toolchain variants exist (`make test-local`, `make lint-local`). They need JDK 25,
uv, and pnpm on the host, and they skip engine tests if Stockfish is not installed.

On Linux the API test container runs as root, so `api/build/` may end up owned by root. Delete
it with `sudo` if a later host build complains.

## Database Access

Connect to the running Postgres with:

```bash
docker compose exec postgres psql -U chess_trainer -d chess_trainer
```

## Backups and Restore

The database holds real training data (AGENTS rule 11). Back it up before applying new
migrations or doing anything risky:

```bash
make backup          # writes backups/<db>_<timestamp>.dump (pg_dump custom format; git-ignored)
```

Restoring is deliberately **not** a make target, because it overwrites live data. To restore a dump into a
**new, empty** database and check it first:

```bash
docker compose exec -T postgres createdb -U chess_trainer chess_trainer_restore
docker compose exec -T postgres pg_restore -U chess_trainer -d chess_trainer_restore < backups/<file>.dump
```

Switching the app to the restored database, or restoring over the live database, is a manual
decision for the owner.

### Scheduled backups (ADR 0027)

The `backup` Compose service (the `postgres:16` image running `scripts/backup_loop.sh`) checks
every 10 minutes and writes a `pg_dump -Fc` dump to `backups/scheduled/` when the newest one there
is older than `BACKUP_INTERVAL_HOURS` (default 24). It then keeps the newest `BACKUP_KEEP`
(default 7) scheduled dumps. Dumps have the same format and naming as `make backup`, so they
restore the same way. It never deletes anything outside `backups/scheduled/`: manual dumps stay
until you remove them. `BACKUP_INTERVAL_HOURS=0` turns it off; `docker compose logs backup` shows
each dump. Its healthcheck (`backup_loop.sh health`, every 5 minutes after a 15-minute start)
turns the service unhealthy in `docker compose ps` when the newest scheduled dump is older than the
interval plus two checks, which means dumps are failing.

### Exporting your data

Settings → **Your data → Download your data** (`GET /api/export`, ADR 0027) saves a zip with your
own games as PGN and your analysis, attempts, schedule, sessions, reviews, and coach
conversations as JSON.

## Resetting the Database

Avoid this: it destroys all imported games, analysis, puzzles, and practice history.
`make clean CONFIRM=delete-all-data` takes a backup first and then removes the volumes. The next
`make up` re-runs all migrations on an empty database.

## Adding a shadcn Component

```bash
cd web
pnpm dlx shadcn@latest add <component-name>
```

## Scaling the Worker

```bash
docker compose up --scale worker=2
```

Multiple worker instances claim different jobs via `SKIP LOCKED`. Each instance gets a unique
`WORKER_INSTANCE_ID` from its hostname.
