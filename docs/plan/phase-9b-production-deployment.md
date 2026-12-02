# Phase 9b: Production packaging and public deployment

**Goal:** a production setup that can be deployed safely, and the checks needed before opening the
app to other people.
**Depends on:** Phase 9.
**Status:** local production packaging done (2026-12-02, ADR 0031); the live stack runs it.
Public deployment stays deferred (owner decision, 2026-11-30): the app stays local and costs
nothing for now.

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
- [x] nginx serves compressed static assets with caching and security headers. *`make
  test-web-prod` (24 checks against a stub API): gzip, `immutable` assets, `no-cache` index, CSP
  and four other headers on pages and assets, SPA fallback, 404 for missing assets, `/api` proxied
  with host and client address, `/actuator` hidden. Live: the 1.0 MB app script arrives as 301 KB
  gzip with `max-age=31536000, immutable`. A browser pass over 12 pages on the clean-clone stack
  logged no console or CSP errors; the board and charts render.*
- [x] A single command starts production with passing healthchecks. *`make prod-up` on a clean
  clone (isolated project, tmpfs database): postgres, api, and web healthy, the API with no host
  port. Live: the switch recreated web and api; game, user, and attempt counts unchanged
  (49,268 / 11 / 22), Flyway still V21. A rerun of `make prod-up` changes nothing.*
- [x] Login and registration are rate limited. *Through nginx to the real API: after 6 requests
  in a row the next is `429` with the API's error body, registration shares the bucket, other
  calls are not limited, and sign-in works again once the bucket refills (7 s later). The sign-in
  form shows "Too many attempts. Wait a minute and try again."*
- Verification: `make test` (API 127, worker 269 + 50 DB, web 151, prod web server 24, scripts)
  and `make lint` passed; `make test-scripts` again after the Makefile fix below.
- Found on the first live run: the Makefile exported `.env` to Compose with Make's parsing, which
  keeps quotes, so a quoted `DB_PASSWORD` reached the services wrong and the API could not connect
  (about 6 minutes down; data untouched). Fixed in the same phase with a regression test
  (`scripts/test_makefile_env.sh`); this also affected `make up`.
