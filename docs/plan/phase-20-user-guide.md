# Phase 20: In-app user guide

**Goal:** users learn how to use every feature and how to get the most out of the coaching loop,
from a guide inside the app, kept current by rule and test.
**Depends on:** Phases 1–19a (it documents them).
**Status:** Done (2026-12-05, ADR 0041).

## Deliverables
- **Web:**
  - the `/guide` index (groups, search) and `/guide/:topicId` topics (`web/src/guide/`);
  - the Guide sidebar item (`g` then `u`);
  - a "How this page works" link in the app header on every page.
- **Content:** getting started, the coaching loop, the daily plan, sessions, games and reviews,
  self review, weaknesses, progress and reports, the training ground, endgames, repertoire,
  practice play, the openings explorer, players, account and data, troubleshooting, and tips.
- **Process:** an AGENTS.md rule, the doc ownership row, and a **User guide** section in the
  phase template.

## Out of scope
- A public (signed-out) guide, translations, video, and interactive tours.
- Developer documentation (stays in `docs/`).

## Contract changes
- Routes `/guide`, `/guide/:topicId`; nav key `u`. No API, schema, env var or dependency change.

## Tests
- `web/src/guide/guide.test.ts`:
  - every signed-in route in `App.tsx` has a topic;
  - every topic's routes and links resolve;
  - topic ids are unique;
  - every sidebar section is covered.
- `GuidePage.test.tsx`:
  - the index groups and searches;
  - a topic renders with its feature link;
  - an unknown topic says so and links back.
- `AppShell.test.tsx`: the header links a covered page to its topic.

## User guide
- This phase creates it.

## Demo
1. Open **Guide** (`g` then `u`): topics by group; search "blunder" to find practice play.
2. On any page, **How this page works** opens its topic; the topic ends with a link back.

## Acceptance checks
Verified 2026-12-05 (`af2e4fc`).
- [x] Every signed-in route has a guide topic. `guide.test.ts` checks all 24 routes in
  `App.tsx`. With `/play` removed from its topic, the test fails and names the route.
- [x] Every page links to its topic, and every topic links to its feature.
  - `AppShell.test.tsx`: the header's **How this page works**.
  - `guide.test.ts`: each topic's **Open …** link resolves to a route.
  - `GuidePage.test.tsx`: the link renders.
- [x] The guide loads with no API calls. Its pages import no API client, and the page test
  renders them with no query client.
- [x] AGENTS.md rule 16, the owning-doc row, the §6 report items and the **User guide** section
  of the phase template (`docs/project_review.md` §6).
- [x] `make test` (API 224, worker 304 + 51 db, web 224) and `make lint` pass. A cold start of a
  clean clone served `/guide/play` with the guide in its bundle. Deployed with `make prod-up`
  (web only; no migration, so no backup was needed).
