.PHONY: help up prod-up down logs ps \
        test test-api test-worker test-worker-db test-web test-web-prod test-scripts lint lint-api lint-worker lint-web \
        test-local lint-local backup clean llm-eval

# Compose reads .env itself. Make reads only DB_USER and DB_NAME (for backup), with quotes stripped,
# and exports nothing from .env: Make keeps quotes that Compose strips, and an exported variable
# overrides .env in Compose, so a quoted DB_PASSWORD gave the services the wrong password
# (scripts/test_makefile_env.sh).
env_value = $(shell [ -f .env ] && sed -n 's/^$(1)=//p' .env | tail -n 1 | sed -e 's/^"\(.*\)"$$/\1/' -e "s/^'\(.*\)'$$/\1/")
DB_USER := $(or $(call env_value,DB_USER),chess_trainer)
DB_NAME := $(or $(call env_value,DB_NAME),chess_trainer)

# ---------------------------------------------------------------------------
# Containerized toolchains (ADR 0006). Only Docker and Make are needed.
# ---------------------------------------------------------------------------

# API: Gradle on JDK 25. The repo is mounted at the same path and the Docker socket is
# mounted so Testcontainers can start Postgres as a sibling container. The host override
# lets the test container reach those sibling ports (Docker Desktop and Linux alike).
# The Gradle cache lives in its own named volume. Never the pgdata volume.
GRADLE_RUN = docker run --rm \
	-v "$(CURDIR):$(CURDIR)" -w "$(CURDIR)/api" \
	-v /var/run/docker.sock:/var/run/docker.sock \
	-v chess-trainer-gradle-cache:/root/.gradle \
	--add-host=host.docker.internal:host-gateway \
	-e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal \
	eclipse-temurin:25-jdk ./gradlew --no-daemon --console=plain

WORKER_TEST_IMAGE = chess-trainer-worker-test
WEB_CHECK_IMAGE   = chess-trainer-web-check

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

# ---------------------------------------------------------------------------
# Stack
# ---------------------------------------------------------------------------

up: ## Build and start all services
	docker compose up --build -d

llm-eval: ## Compare AI models: ask the configured model fixed questions and validate the answers (ADR 0043)
	mkdir -p llm-eval-results
	docker compose run --rm --no-deps -v "$(CURDIR)/fixtures:/fixtures:ro" -e FIXTURES_DIR=/fixtures \
		-v "$(CURDIR)/llm-eval-results:/out" \
		worker python -m worker.llm_eval $(ARGS)

prod-up: ## Build and start in production mode: nginx serves the built web app (ADR 0031)
	docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d

down: ## Stop all services (data is kept)
	docker compose down

logs: ## Tail logs for all services
	docker compose logs -f

ps: ## Show service status
	docker compose ps

# ---------------------------------------------------------------------------
# Tests and lint (canonical: containerized)
# ---------------------------------------------------------------------------

test: test-api test-worker test-worker-db test-web test-web-prod test-scripts ## Run all tests in containers (API, worker, worker DB, web, prod web server, scripts)

test-api: ## API tests (JUnit + Testcontainers) on JDK 25
	# --rerun: always execute tests; never report results cached from a previous run.
	$(GRADLE_RUN) test --rerun

test-worker: ## Worker tests (pytest) on Python 3.12 with Stockfish
	docker build -q --build-context repo=. --target test -t $(WORKER_TEST_IMAGE) worker >/dev/null
	docker run --rm -v "$(CURDIR)/fixtures:/fixtures:ro" -e FIXTURES_DIR=/fixtures \
		-v "$(CURDIR)/api/src/main/resources/content:/content:ro" -e CONTENT_DIR=/content \
		$(WORKER_TEST_IMAGE) pytest -q

TEST_DB_NET = chess-trainer-test-db
TEST_DB_CONTAINER = chess-trainer-test-db-postgres

test-worker-db: ## Worker DB tests (pytest -m db) against a throwaway Postgres on tmpfs
	docker build -q --build-context repo=. --target test -t $(WORKER_TEST_IMAGE) worker >/dev/null
	@docker rm -f $(TEST_DB_CONTAINER) >/dev/null 2>&1 || true
	@docker network rm $(TEST_DB_NET) >/dev/null 2>&1 || true
	docker network create $(TEST_DB_NET) >/dev/null
	docker run -d --rm --name $(TEST_DB_CONTAINER) --network $(TEST_DB_NET) \
		--tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=test -e POSTGRES_DB=chess_trainer_test \
		postgres:16 >/dev/null
	status=0; docker run --rm --network $(TEST_DB_NET) \
		-v "$(CURDIR)/api/src/main/resources/db/migration:/migrations:ro" -e MIGRATIONS_DIR=/migrations \
		-e TEST_DB_URL=postgresql://postgres:test@$(TEST_DB_CONTAINER):5432/chess_trainer_test \
		$(WORKER_TEST_IMAGE) pytest -q -m db || status=$$?; \
		docker rm -f $(TEST_DB_CONTAINER) >/dev/null 2>&1; docker network rm $(TEST_DB_NET) >/dev/null 2>&1; \
		exit $$status

test-scripts: ## Shell script tests: scheduled backups (ADR 0027), notices (ADR 0029), Makefile .env handling
	docker run --rm -v "$(CURDIR)/scripts:/scripts:ro" postgres:16 sh /scripts/test_backup_loop.sh
	docker run --rm -v "$(CURDIR):/repo:ro" postgres:16 sh /repo/scripts/test_check_notices.sh /repo
	sh scripts/test_makefile_env.sh Makefile

test-web-prod: ## Production web server: headers, compression, proxy, rate limit (ADR 0031)
	sh scripts/test_web_prod.sh

test-web: ## Web tests (Vitest)
	docker build -q --build-context repo=. -t $(WEB_CHECK_IMAGE) web >/dev/null
	docker run --rm $(WEB_CHECK_IMAGE) pnpm test

lint: lint-api lint-worker lint-web ## Run all linters in containers (ktlint, ruff, eslint + tsc)

lint-api: ## ktlint
	$(GRADLE_RUN) ktlintCheck

lint-worker: ## ruff
	docker build -q --build-context repo=. --target test -t $(WORKER_TEST_IMAGE) worker >/dev/null
	docker run --rm $(WORKER_TEST_IMAGE) ruff check src tests

lint-web: ## eslint + TypeScript type check
	docker build -q --build-context repo=. -t $(WEB_CHECK_IMAGE) web >/dev/null
	docker run --rm $(WEB_CHECK_IMAGE) sh -c "pnpm lint && pnpm typecheck"

# ---------------------------------------------------------------------------
# Host toolchains (faster; needs JDK 25, uv, pnpm). Not valid for phase sign-off.
# ---------------------------------------------------------------------------

test-local: ## Run all tests with host toolchains
	(cd api && ./gradlew test --rerun)
	(cd worker && uv run --extra dev pytest -q)
	(cd web && pnpm test)

lint-local: ## Run all linters with host toolchains
	(cd api && ./gradlew ktlintCheck)
	(cd worker && uv run --extra dev ruff check src tests)
	(cd web && pnpm lint && pnpm typecheck)

# ---------------------------------------------------------------------------
# Data safety (AGENTS rule 11)
# ---------------------------------------------------------------------------

backup: ## Dump the running database to backups/ (pg_dump custom format)
	@mkdir -p backups
	@docker compose ps --status running postgres | grep -q postgres || \
		{ echo "postgres is not running; start it with 'make up' first."; exit 1; }
	@f="backups/$(DB_NAME)_$$(date +%Y%m%d_%H%M%S).dump"; \
	docker compose exec -T postgres pg_dump -U "$(DB_USER)" -d "$(DB_NAME)" -Fc > "$$f.partial" && \
	mv "$$f.partial" "$$f" && echo "Backup written: $$f ($$(du -h "$$f" | cut -f1))" || \
	{ rm -f "$$f.partial"; echo "Backup FAILED"; exit 1; }

clean: ## DESTROYS ALL DATA. Requires CONFIRM=delete-all-data; takes a backup first
	@if [ "$(CONFIRM)" != "delete-all-data" ]; then \
		echo "Refusing: 'make clean' deletes the database volume and all training data."; \
		echo "If you really mean it: make clean CONFIRM=delete-all-data"; \
		exit 1; \
	fi
	$(MAKE) backup
	docker compose down -v
	@echo "All volumes removed. The backup above is the only copy of the old data."
