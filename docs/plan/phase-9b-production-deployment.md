# Phase 9b: Production packaging and public deployment

**Goal:** a production setup that can be deployed safely, and the checks needed before opening the
app to other people.
**Depends on:** Phase 9.
**Status:** local production packaging in progress (2026-12-02, ADR 0031). Public deployment
stays deferred (owner decision, 2026-11-30): the app stays local and costs nothing for now.

## Deliverables
- **Production packaging (local, ADR 0031):**
  - A multi-stage `web` Dockerfile serving the static build from nginx, with gzip (brotli is not
    in the stock image), caching, and security headers.
  - An nginx reverse proxy for `/api/*` with rate limiting on login and registration; the API's
    host port is removed so the limit cannot be bypassed.
  - `docker-compose.prod.yml` (an override; `make prod-up`) with healthchecks for postgres, api,
    and web, restart policies, and the existing required-variable checks (`DB_PASSWORD`).
- **Public deployment (deferred):**
  - TLS, a production CORS origin, and `server.servlet.session.cookie.secure: true` (secure
    cookies need HTTPS).
  - A deployment guide and `scripts/deploy.sh`.
  - **Before opening to others:** review the chess.com API terms and rate limits (`plan.md` §11),
    and decide who may register.

## Out of scope
- Paid hosting choices until the owner asks for them.

## Contract changes
- `docker-compose.prod.yml`; `make prod-up` and `make test-web-prod`; `COMPOSE_FILE` (Compose's
  own variable) listed commented in `.env.example` (ADR 0031). No endpoint, table, or app env var.

## Tests
- Infra: the production compose comes up healthy, and nginx serves compressed assets with the
  expected headers.

## Demo
1. `make prod-up`, then `docker compose ps`: postgres, api, and web are healthy (README, Phase 9b).

## Acceptance checks
- [ ] nginx serves compressed static assets with caching and security headers.
- [ ] A single command starts production with passing healthchecks.
- [ ] Login and registration are rate limited.
