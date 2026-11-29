# Phase 0: Walking skeleton

**Goal:** every service starts with one command, and the user can see that each one is healthy.
**Depends on:** nothing.
**Status:** done. Re-verified 2026-11-29 (S1 cold clone, S2 make targets).

## Deliverables
- **Infra:** repository scaffold, Makefile, and Docker Compose with postgres, api, worker, and web.
- **DB:** V1 creates `users` and `service_heartbeats`.
- **API:** `/actuator/health` and `/api/status`.
- **Worker:** a loop that writes a heartbeat every `WORKER_POLL_SECONDS` and checks whether Ollama is
  reachable and whether its model is ready.
- **Web:** a Status page showing every service and Ollama.

## Out of scope
- Any chess functionality.

## Contract changes
- Tables `users` and `service_heartbeats`.
- `GET /api/status`.
- The env vars in `.env.example`.

## Tests
- `ApiApplicationTests.contextLoads`: the context starts and Flyway applies the migrations.
- `test_config.py`: worker settings load from env.

## Demo
1. `cp .env.example .env && make up`
2. Open http://localhost:5176/status. Every service is green and the worker heartbeat age is shown.

## Acceptance checks
- [x] A cold `docker compose up --build` works from a clean checkout (verified 2026-11-29).
- [x] Migrations apply on an empty database (V1–V11 verified 2026-11-29).
- [x] `make test` and `make lint` pass (containerized, 2026-11-29).
- [ ] `.env.example` is complete and consistent. Its `REVIEW_PROMPT_VERSION=v1` contradicts the
      worker default `v2` (F8, S6).
