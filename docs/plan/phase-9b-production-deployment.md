# Phase 9b: Production packaging and public deployment

**Goal:** a production setup that can be deployed safely, and the checks needed before opening the
app to other people.
**Depends on:** Phase 9.
**Status:** deferred (owner decision, 2026-11-30): the app stays local and costs nothing for now.

## Deliverables
- **Production packaging:**
  - A multi-stage `web` Dockerfile serving the static build from nginx, with gzip or brotli,
    caching, and security headers.
  - An nginx reverse proxy for `/api/*` with rate limiting, including login and registration.
  - `docker-compose.prod.yml` with env validation, healthchecks, and restart policies.
  - A production CORS origin and `server.servlet.session.cookie.secure: true`.
  - A deployment guide and `scripts/deploy.sh`.
- **Before opening to others:** review the chess.com API terms and rate limits (`plan.md` §11),
  and decide who may register.

## Out of scope
- Paid hosting choices until the owner asks for them.

## Contract changes
- `docker-compose.prod.yml`; new production env vars in `.env.example` (ADR first, AGENTS rule 9).

## Tests
- Infra: the production compose comes up healthy, and nginx serves compressed assets with the
  expected headers.

## Demo
1. Run `docker compose -f docker-compose.prod.yml up` and check health.

## Acceptance checks
- [ ] nginx serves compressed static assets with caching and security headers.
- [ ] A single command starts production with passing healthchecks.
- [ ] Login and registration are rate limited.
