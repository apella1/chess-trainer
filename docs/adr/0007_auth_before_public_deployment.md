# ADR 0007: Authentication Ships Before Public Deployment

## Status
Accepted (2026-11-29). Phase files are renamed in stabilization workstream S3.

## Context
The original roadmap put the public landing page and production deployment (Phase 8) before
multi-user authentication and tenant isolation (Phase 9). Until auth ships:

- Every `/api/*` endpoint is open, and data is selected by a `?username=` query parameter.
- Anyone who can reach the API can read any user's games, reviews, and practice history.
- Anyone can start syncs, which queue Stockfish and LLM work for arbitrary chess.com usernames.
  That costs compute and puts load on chess.com's API on this project's behalf.

AGENTS rule 15 tried to mitigate this, but the phase order still invited deploying an open API.

## Decision
The order is swapped:

- **Phase 8: Multi-user authentication and tenant isolation** (was Phase 9).
- **Phase 9: Landing page and production deployment** (was Phase 8).

No public deployment of the API happens before Phase 8 is complete. The landing page's demo
widget uses only static fixture data and makes no API calls.

## Rationale
- Security and privacy come before exposure: nothing ships publicly that leaks data.
- The landing page's "Get Started" flow needs registration to exist anyway.
- Neither phase depends on the other's deliverables, so swapping them costs nothing.

## Consequences
- References to the old numbers must be updated in S3: `plan.md`, `api_design.md`,
  `data_model.md`, `SecurityConfig.kt`, `application.yaml`, and the README Build Status.
- Phase 10 (onboarding) now follows deployment as before, and its "sign up" step can rely on
  Phase 8.
