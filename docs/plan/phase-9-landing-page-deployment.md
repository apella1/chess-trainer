# Phase 9: Landing page and production deployment

**Goal:** a polished public front door and a production setup that can be deployed safely.
**Depends on:** Phase 8 (ADR 0007).
**Status:** planned. This was Phase 8 before 2026-11-29.

## Deliverables
- **Public landing page:**
  - A hero section with the value proposition and a CTA ("Analyze my games").
  - An interactive demo puzzle widget backed by **static fixture data only**. It makes no API
    calls (AGENTS rule 15).
  - "Why Chess Trainer" value pillars: level-aware mistakes rather than raw engine numbers,
    puzzles from your own games, local AI reviews, and evidence-based progress.
  - A feature showcase (game replay, eval chart, AI review), aimed at 1000–1400 rapid players.
  - A footer with the repository link, docs, GPL-3.0 notices for Stockfish and python-chess, and
    a privacy disclosure.
- **Routing split:** visitors who are not logged in get the public pages; logged-in users get the
  app shell.
- **Production packaging:**
  - A multi-stage `web` Dockerfile serving the static build from nginx, with gzip or brotli,
    caching, and security headers.
  - An nginx reverse proxy for `/api/*` with rate limiting.
  - `docker-compose.prod.yml` with env validation, healthchecks, and restart policies.
  - A production CORS origin.
  - A deployment guide and `scripts/deploy.sh`.
- **Compliance:** review the chess.com API terms and rate limits before opening the app to others
  (`plan.md` §11).

## Out of scope
- Onboarding wizard (Phase 10).
- Paid tiers (a non-goal).

## Contract changes
- `docker-compose.prod.yml`.
- New production env vars in `.env.example`.
- No API changes, except possibly a public health endpoint.

## Tests
- Web: the landing page and demo widget render with the API unreachable.
- Infra: the production compose comes up healthy, and nginx serves compressed assets with the
  expected headers.

## Demo
1. Open the root URL in a private window and solve the demo puzzle.
2. Click **Get started** and register.
3. Run `docker compose -f docker-compose.prod.yml up` and check health.

## Acceptance checks
- [ ] The landing page is responsive across mobile, tablet, and desktop.
- [ ] Logged-out visitors trigger no backend errors and no protected API calls.
- [ ] nginx serves compressed static assets with caching and security headers.
- [ ] A single command starts production with passing healthchecks.
- [ ] GPL-3.0 attribution for Stockfish and python-chess is in the footer.
