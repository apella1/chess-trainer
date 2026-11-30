# ADR 0014: Reviews are generated on demand
## Status
Accepted (2026-11-30, requested by the owner). Amended by ADR 0020: requests are explicit (a button, not page load), recorded per
account, announced in the header, and polled in hidden tabs too.
## Context
Until now, every finished analysis queued a `review_game` job (`plan.md` §3, step 4). With a
backlog of thousands of games, that meant thousands of Ollama calls for reviews nobody opens.
The local LLM is the most expensive resource in the stack, and F21 had to throttle reviews to
one per five analyses just to keep analysis moving.
## Decision
- Analysis no longer queues reviews. It queues only `generate_puzzles`.
- A review is generated only when it is explicitly requested:
  - `POST /api/games/{gameId}/review` (new). It queues a review only if the game has no review
    with content and no review job pending or running, so repeated calls are idempotent.
  - `POST /api/games/{gameId}/review/regenerate` (existing), which always asks for a new review.
  Both mark the job payload with `"on_demand": true`.
- The web app calls the request endpoint from the game page's review panel, and only while that
  page is visible (`document.visibilityState === "visible"`). A hidden tab neither requests nor
  polls.
- The worker claims only `review_game` jobs with `"on_demand": true`. Older automatically queued
  review jobs are never claimed.
- Requested reviews are claimed first (`review_game`, then `generate_puzzles`, then
  `analyze_game`), oldest first, because a user is waiting on the page. This replaces the F21
  review slot (`main.ClaimPolicy`, `REVIEW_EVERY_N_ANALYSES`), which is removed.
## Rationale
- Ollama time is spent only on games a user actually looks at.
- Requests come from a person reading one page at a time, so putting them first cannot starve
  analysis in practice.
- An explicit endpoint keeps `GET /api/games/{gameId}/review` free of side effects.
## Consequences
- Not every analyzed game has a review. Phase 4's acceptance check becomes "opening an analyzed
  game's page produces its review".
- The first view of a game waits for one Ollama call (typically under a minute) while the panel
  shows a generating state.
- Review jobs queued before this change stay `pending` and are ignored. Clearing them is a
  separate, owner-approved data step.
- Empty review rows left by outages (F26) count as "no review", so viewing such a game requests a
  real one.
