# Improvement plan (owner feedback, 2026-11-30)

This document owns the inventory, prioritization, progress, and implementation history of the
owner's "Bug fixes and feature improvements" request (received 2026-11-30, after Phase 9). Scope
and acceptance checks for each unit of work live in the owning files linked below; phase status
lives in [`plan.md`](plan.md) §8. Update this file in the same change as the work it records.

**Goal of the request:** evolve the app from a game-review tool into a personalized training
platform: understand mistakes, talk to an AI coach about positions, practise with real hints,
study openings and master games, and get recommendations from your own play. The emphasis is on
understanding, not on memorizing engine moves.

## 1. Where the work goes, and in what order

| Order | Unit | Items | Why here |
|---|---|---|---|
| 1 | **S7** — UX defects and consistency ([`project_review.md`](project_review.md) §4) | 1.1–1.5, 4, A1–A4, A7–A8 | Defects in shipped behaviour. AGENTS §0: an open stabilization workstream is the current work. Phase 10 adds new screens, which should be built on the shared button, modal, hint, and navigation patterns S7 creates. Small, no new tables. |
| 2 | **Phase 9c** — review requests and notifications ([`phase-9c-review-requests.md`](plan/phase-9c-review-requests.md)) | 2.1, 2.4, A6 | Phase 10's "first value" step reads the first review and shows progress by stage. Both depend on how reviews are requested and how background work is shown. Building Phase 10 first would build on the header indicators this phase removes. |
| 3 | **Phase 10** — guided first-value onboarding ([`phase-10-first-value-onboarding.md`](plan/phase-10-first-value-onboarding.md)) | (unchanged goal) | Already designed and the smallest path to a new user's first value. Amended to use 9c's review requests and S7's components. |
| 4 | **Phase 10b** — AI coach and integrated analysis ([`phase-10b-ai-coach.md`](plan/phase-10b-ai-coach.md)) | 2.2, 2.3 (absorbs 12d) | Largest new capability. Needs ADRs (conversation storage, grounding and validation of free-form answers under AGENTS rule 5, engine facts for arbitrary positions, response latency on the local model). Not needed for onboarding; reuses 9c's request and notification flow. |
| 5 | **Phase 10c** — training ground ([`phase-10c-training-ground.md`](plan/phase-10c-training-ground.md)) | 3.1, 3.2, 3.4, A5 (absorbs 12a) | Lessons and opening courses explain ideas through the AI coach (10b). Needs content and data-source decisions with license checks (AGENTS rule 8). |
| 6 | **Phase 11** — evidence-based improvement loop, now with personalized recommendations ([`phase-11-improvement-loop.md`](plan/phase-11-improvement-loop.md)) | 3.3 | Recommendations need 10c's catalogue (openings, themes, lessons) to recommend from, and Phase 11's baselines to adapt to progress. |
| — | Phase 9b (deferred), Phase 12 (optional) | — | Unchanged, except 12a and 12d move into 10c and 10b. |

Section 4 of the request (consistency) is not a separate phase. Each unit above must apply its
patterns everywhere they belong. S7 creates the shared components; later phases must use them.
Each acceptance list includes a consistency check. Section 5 (planning and documentation) is this
file.

## 2. Issue inventory

Severity: **high** = breaks a user's trust or the purpose of a feature; **medium** = clear UX
defect or missing capability; **low** = polish. Complexity: **S** (hours), **M** (a day or two),
**L** (a phase on its own), **XL** (several ADRs).

| ID | Item | Type | Severity | Complexity | Depends on | Unit | Status |
|---|---|---|---|---|---|---|---|
| 1.1 | Going "home" seems to sign you out | Bug (UX) | High | S | — | S7 | Done (S7) |
| 1.2 | Arrow keys: ←/→ previous/next move, ↑/↓ first/last move, in every game view | Bug (UX) | Medium | S | — | S7 | Done (S7) |
| 1.3 | App modals instead of browser confirms (unfollow and any other destructive action) | Improvement | Medium | M | Dialog primitive (Radix, already in the BOM) | S7 | Done (S7) |
| 1.4 | Prominent, consistent calls to action (one button hierarchy) | Improvement | Medium | M | — | S7 | Done (S7) |
| 1.5 | Hints reveal only the piece to move, never the destination | Bug | High | S | — | S7 | Done (S7) |
| 2.1 | Reviews start only when requested, show an estimate, keep running in the background, and notify on completion | Feature change | Medium | L | S7 (components) | 9c | Done (9c) |
| 2.2 | AI conversations about puzzles, practice positions, and reviews, persisted per puzzle and per game | Feature | Medium | XL | 9c | 10b | Done |
| 2.3 | Analysis integrated into the game view; explanations of why (threats, ideas, why alternatives fail) | Feature | Medium | XL | 10b's grounding | 10b | Done |
| 2.4 | Remove the header's "Analyzing" and "failed" indicators; show review-request status instead | Improvement | Low | S | 2.1 | 9c | Done (9c) |
| 3.1 | Training ground beyond your own games: master games, openings, themes, structured lessons | Feature | Medium | XL | 10b | 10c | Done |
| 3.2 | Progressive, resumable opening courses (for example the Ruy Lopez) | Feature | Medium | L | 3.1 | 10c | Done |
| 3.3 | Recommendations from your games, recurring mistakes, and followed players' games | Feature | Medium | L | 3.1, Phase 11 baselines | 11 | Done |
| 3.4 | More training themes, ordered by mastery level, with a progression path | Feature | Medium | L | 3.1 | 10c | Done |
| 4 | Consistency across views (AI patterns, navigation, CTAs, loading states, modals, persisted history) | Cross-cutting | Medium | — | — | All units | Ongoing |

### Additional findings (found while triaging, 2026-11-30)

| ID | Finding | Severity | Unit | Status |
|---|---|---|---|---|
| A1 | The hint fetches the full solution to the browser (`PuzzleBoard.handleHint` calls `fetchPuzzleSolution`), so dev tools reveal it. With 1.5 the board shows only the piece; a server-side hint that never sends the move is decided in 10b (new endpoint, ADR). | Low | S7 (UI), 10b (endpoint) | Done (S7 UI; 10b endpoint and server judging, ADR 0023) |
| A2 | 1.1's cause: the app's logo links to `/`, the public landing page, which looks signed out (before Phase 9 it offered only "Create an account" and "Sign in"). The session itself is intact. `/login` and `/register` also show their forms to a signed-in browser. | High | S7 | Done (S7) |
| A3 | No shared button or dialog components: 8 different primary-button class strings in 14 files. Radix is in the BOM but not installed (`frontend.md`). | Medium | S7 | Done (S7) |
| A4 | The eval chart legend ("White winning ←, → Black winning") points the wrong way (Phase 9 follow-up). | Low | S7 | Done (S7) |
| A5 | Puzzles whose source move is no longer an error under classifier `6`/`7` are still served (Phase 8b follow-up). Retiring them must be versioned (AGENTS rule 11). | Medium | 10c | Done (ADR 0025) |
| A6 | Review polling stops while the tab is hidden (ADR 0014). That conflicts with "keep running in the background and notify" (2.1). | Medium | 9c | Done (9c) |
| A7 | ↑/↓ scroll the page by default. 1.2 must not steal them while the user is typing or scrolling a list; the handler must be scoped. | Low | S7 | Done (S7) |
| A8 | The landing page's sample replay has no keyboard navigation (same pattern as 1.2). | Low | S7 | Done (S7) |
| A10 | Regenerating a review with the same model and prompt version replaces the stored review (`db.insert_review`, `ON CONFLICT ... DO UPDATE`), so the earlier text is lost. That conflicts with AGENTS rule 11 (re-derived data keeps history). S7 makes the UI say so and confirm first; keeping history needs a versioned row (additive migration, ADR). | Medium | 9c | Done (9c) |
| A11 | Arrow presses that arrived before a re-render were lost: `setSearchParams` gives its updater the last render's URL. Found by the S7 browser check. | Medium | S7 | Done (S7) |
| A12 | The fixture games produce no puzzles that pass the puzzle filters, so browser checks of Train must seed one (Phase 9 hit the same limit). A fixture game with a qualifying puzzle would make cold-start demos complete. | Low | 9c | Done (9c) |
| A9 | Phase 12d (LLM puzzle hints) overlaps 2.2; Phase 12a (Lichess puzzles, CC0) is the natural source for 3.4's themes. Both moved. | — | 10b, 10c | Done (docs) |

## 3. Progress

Status values: **Pending**, **In progress**, **Done**, **Blocked** (with the reason). Update the
inventory rows above and add a history entry below for every change in status.

| Unit | Status | Blocked on |
|---|---|---|
| S7 | Done (2026-11-30) | — |
| 9c | Done (2026-12-01) | — |
| 10 | Done (2026-12-01) | — |
| 10b | Done (2026-12-01) | — |
| 10c | Done (2026-12-01) | — |
| 11 | Done (2026-12-01) | — |

## 4. Implementation history

Newest first. Each entry: date, unit, what changed (commits), decisions taken (with ADR links),
tests and verification, and findings added.

- **2026-12-03 — Four more opening courses** (Phase 10c content; no schema, endpoint, or code
  change). The Italian Game (C50–C59), Scotch Game (C45), Scandinavian Defence (B01), and London
  System (D00, D02, A46, A48), chosen from the owner's most-played openings. Same format and checks
  as the Ruy Lopez (ADR 0024): 5 steps each, 23, 23, 19, and 22 practice positions; lines named from
  lichess chess-openings (CC0); every line move checked with Stockfish at the club band (unmarked
  moves are not mistakes, `?`/`??` moves are, `?!` moves are inaccuracies), and moves named in the
  text appear in the step's lines. Progress recommendations pick them up by ECO range (ADR 0026).
- **2026-12-01 — Phase 11 done** (`846d8e0` ADR, `f00645c` API, `7ad55f6` web, `93f713f`
  performance fix; ADR 0026 decided under the owner's delegation).
  - Progress report (`/progress`): per mistake type, the rate per 100 moves in up to 50 games
    before the first practice attempt and up to 50 after, in one classifier version; a direction
    only with 10 games and 300 moves per side and |z| ≥ 1.96, otherwise "Not enough data yet" or
    "No clear change"; puzzles next to games labelled as correlation; methodology notes.
  - Adaptive priority: persistent or hard types get up to half of the daily queue's new-puzzle
    slots, and lead "Focus on top weaknesses".
  - 3.3: recommendations (focused session, theme, Ruy Lopez course by ECO, Opera Game for opening
    errors, followed players' moves), each with its count and games.
  - Measured on live data: the followed-players search took 3.8 s and was bounded to 0.1 s.
  - Phase 10c follow-through: the one stale puzzle was retired live (classifier 7), and all 5
    master games finished analysis.
- **2026-12-01 — Phase 10c done** (`65b686a` ADRs, `0c6c36b` V20, `823c82b` stale puzzles,
  `1e4ca69` content, `0f6d4e5` coach facts, `9c62652` API, `3f10238` web; ADR 0024 and ADR 0025
  decided under the owner's delegation).
  - 3.1, 3.2: Training section (`/training`) with Openings, Themes, and Master games and today's
    suggestion (also on Sessions). The Ruy Lopez course has 5 steps and 21 practice positions;
    every line and position is checked with python-chess and Stockfish (main-line moves are not
    errors at the club threshold; moves marked `?` are). Five public-domain master games
    (1851–1907) open in the game view with player names, source, and license, and the coach.
  - 3.4: 17 themes over three levels with mastery (8 of the last 10) and learn next, practised on
    680 Lichess puzzles (CC0, 40 per theme, file of 2026-11-11, checksum recorded), labelled
    supplementary and kept out of own training, statistics, and the schedule.
  - A5: stale own puzzles are retired (`active = false`, time, classifier version), never deleted;
    1 live puzzle qualifies.
  - Positional themes (outposts, weak squares, pawn structures) are not included: no Lichess tag
    covers them (follow-up).
- **2026-12-01 — Phase 10b done** (`0a6d6f5` ADRs, `601c376` V19, `61a045d` worker, `657ac61`
  API and puzzle board, `5d22fc0` and `11fe4b2` web, `172aa20` facts fix, `66f773e` test fix;
  ADR 0022 and ADR 0023 decided under the owner's delegation).
  - 2.2: `CoachPanel` on the game view, Train, and sessions. A question queues one
    `coach_answer` job (claimed first): stored evals plus a depth-12 threat search, hanging
    pieces, and material become the facts; the answer is validated (moves and numbers from the
    facts) and stored with its facts and versions, or `flagged`. Answers took 2–5 s of job time
    live, 8–14 s in the browser behind a running analysis.
  - 2.3: the game view shows the move next to the engine's best move and line (SAN), the
    winning chances before and after, Show best move, Find a better move, previous and next
    mistake, and a first-visit guide with a `?` to reopen it.
  - A1: attempts are judged on the server, hints send only the square, and `/solution` waits for
    an attempt. Found along the way: the board compared moves without the promotion piece, so a
    promotion puzzle could never be solved (fixed, with a test).
  - Found during verification: the coach facts listed hanging pieces under mover/opponent keys,
    and the model called the opponent's queen "your queen"; pieces now carry their colour
    (`172aa20`). An AppShell test checked the redirect once and failed under load (`66f773e`).
- **2026-12-01 — Phase 10 done** (`c7c90c9` V18, `8b4963a` worker, `28a0e23` API, `eebfcbd` web,
  fixes `8dc2781` and `c8f74e2`; ADR 0021 approved by the owner).
  - A player's first sync gives its 10 newest games a first-pass job (priority 1, depth 10),
    claimed ahead of every backlog; the full-depth run follows as a new run and the first-pass run
    is kept. A re-analysis now keeps the game `done`, so its page and review stay available.
  - `/welcome`: stages with estimates, the first review through 9c's request flow, the most
    instructive game and its puzzle; empty states with the static sample game; any way forward
    or **Skip for now** marks the account onboarded.
  - Found during verification: first passes recorded depth 10 but searched at depth 14
    (`8dc2781`, with a test on the depth the engine receives). Sign-up to first review went from
    67 s to 37 s.
- **2026-12-01 — Phase 9c done** (`355e754` V17, `b9a5552` worker, `454b3a0` API, `5c4b903` web,
  `7a8e3f5` fixture; ADR 0020 approved by the owner, amending ADR 0014).
  - 2.1: reviews start from **Get an AI review** or "Train this game's mistakes", never on page
    load. Requests are recorded per account (`review_requests`), show a queue position and an
    estimate (median of the last 20 review jobs), keep polling in a hidden tab (A6), and are
    announced by a header bell.
  - 2.4: the activity pill shows only the player's sync and review requests; engine counts and
    failed jobs stay on Status and the Games page.
  - A10: regenerating writes the next revision of `game_reviews`; a retried job writes once.
  - A12: `fixtures/pgn/missed_recapture.pgn` yields a puzzle that passes the filters.
  - Decisions: request status is derived from the job and review when read (no worker writes);
    `lib/activity.ts`, `usePageVisible`, and `POLLING.ACTIVITY_IDLE` were removed as unused.
- **2026-11-30 — S7 done** (`cdde568`, `17e41c8`, docs in the following commit).
  - 1.1: the logo goes to `/sessions`; `RedirectIfSignedIn` sends a signed-in browser from `/`,
    `/login`, and `/register` to the app using the local hint only (rule 15), and `RequireAuth`
    clears a stale hint so an expired session ends on the sign-in form.
  - 1.2: `useMoveNavigation` (←/→, ↑/↓) in the game view, and in the landing replay only while it
    has focus. The browser check found lost presses (A11), fixed with a ref.
  - 1.3: `ui/ConfirmDialog` on the native `<dialog>` (`hooks/useModal`, moved out of `AppShell`):
    unfollow, and regenerate review (which replaces the review, finding A10).
  - 1.4: `ui/Button` and `buttonVariants` (primary, secondary, ghost, destructive; sm, md, lg) replace
    the hand-written button classes in 15 files; error-state retries became buttons.
  - 1.5: hints mark only the piece's square.
  - A4: the eval legend reads "Above 50%: White is winning".
  - Decisions: no Radix dependency (the native dialog already gives focus trapping, Escape, and an
    inert background); the redirect trusts the hint and lets `RequireAuth` verify, instead of
    calling `/api/auth/me` from public pages.
- **2026-11-30 — Triage (docs only).** The request was inventoried and mapped to S7, 9c, 10, 10b,
  10c, and 11 (section 1). Phase 10 was amended (depends on S7 and 9c), Phase 11 gained
  recommendations (3.3), Phase 12a and 12d were moved into 10c and 10b, and new phase files were
  written for 9c, 10b, and 10c. Findings A1–A9 were recorded from reading the code: the hint shows
  the destination square (`PuzzleBoard.handleHint`), unfollow uses `window.confirm`
  (`PlayersPage`), the game view has buttons but no arrow-key handling (`GameDetailPage`), and the
  app logo links to the public landing page (`AppShell`). No code changed.

## 5. Testing record

Per unit, the tests that prove it and the verification done. Named tests and acceptance checks are
in each phase file or workstream; record here what was actually run.

| Unit | Tests and verification | Outstanding |
|---|---|---|
| Triage | Code reading only (no behaviour changed) | — |
| 11 | API: 5 `ProgressMathTest` (rate, gates, direction, ECO ranges) and 6 progress integration tests (per 100 moves and one version; persistent vs fewer; accuracy in and out of priority; queue priority; evidence on every recommendation, one move per followed game; empty player). Worker: 2 content tests (master-game `MistakeTypes` are classifier types; courses name their ECO). Web: `progress.test` (4, including no causal words), `ProgressPage.test` (5). `make test` (API 110, worker 269 + 50 DB, web 144) and `make lint` pass. Cold clean-clone stack: empty report, then 5 uploaded fixture games: classifier 7, rates per 100 moves, `not_enough_data` after practice, a theme recommendation with its game, `/progress` served. Live: no migration (no backup needed), rebuild, counts intact, endpoint 401 without a session; query timings measured. | Not checked in a browser. Persistent and struggling priority are covered by integration tests only: the clean-clone fixtures yield one puzzle, and live practice has no type with 5 attempts. |
| 10c | Worker: 8 content tests (course lines and positions legal and matching their FEN, text moves in the step's lines, engine check of main lines and marked mistakes, Lichess subset legality and solutions), 2 retire DB tests, classifier-upgrade retire test, coach `players_move` test. API: 5 training integration tests (import with source/license and idempotent, course resume per account, themes level/mastery/learn next, bundled puzzles excluded from own training and schedule, master games readable and not reviewable) and a claim test (library player not followed). Web: `parseLine`, TrainingPage 4, CoursePage 4, ThemePracticePage 2, master-game view 1, nav. `make test` (API, worker 267 + 50 DB, web 135) and `make lint` pass. Cold clean-clone stack: V20, import counts, course step completed and resumed, themes, Lichess labels, `/api/puzzles/next` 204, master game 404 review, 0 schedule rows; SPA routes served. Live: backup, V20, import, counts intact. | Pages were not checked in a browser (component tests and API flow only). The live stale puzzle is retired on its game's next puzzle generation, not yet observed. Live master games analyze behind a 38,942-job backlog (1 of 5 done after about 3 minutes). |
| 10b | Worker: 23 coach tests (lines, material, hanging pieces, facts for a move and a puzzle, 10 validation cases, retry then flag, outage stores nothing, one answer per job, skip when answered; threat search against Stockfish) and 6 DB tests (move and puzzle context, one answer per question, history window, one context per thread, coach answers claimed first). API: 8 coach integration tests (empty thread, one job per question and 409 while open, answered and flagged, failed then ask again, 409/400 refusals, isolation 404, puzzle only after an attempt, `pvUci`) and 2 puzzle tests (server judging ignores the client; hint square and gated solution). Web: 5 CoachPanel, 5 new PuzzleBoard (server verdict, promotion UCI, practice replay, coach after the attempt, move taken back on error), 7 game view. `make test` (API 94, worker 257 + 48 DB, web 122) and `make lint` pass. Live model probe (`qwen3:8b`): 4 of 4 answers valid, 2–12 s. Browser, cold clean-clone stack with the local model: guide, SAN best move and line, show best move, coach answer (ok), persistence, session panel, isolation 404, no console errors in one run; hint square, no early solution, server verdict with solution, Train coach answer in another run of the same commit (the fixture games yield one puzzle, which the first run's session used). | Flagged answers were not produced live (covered by unit tests). Answer reasoning is not checked beyond moves and numbers. Hidden-tab polling of the coach is not exercised in the browser. |
| 10 | API: 6 onboarding integration tests (onboarded flag and idempotent completion, NO_GAMES, ANALYZING with progress and estimate, READY preferring a game with a puzzle, current-run and owner filters, isolation) and a sync test (newest game gets the first pass; a later sync none). Worker: first-pass depth reaches the engine, full depth otherwise, first pass never replaces an analysis, supersede requeues puzzles, re-analysis keeps the game done (unit); claim priority, fair share among first passes, reviews still first, failed re-analysis keeps `done`, requeue once (DB). Web: 12 wizard and gate tests, plus registration when chess.com is unreachable. `make test` (API, worker 234 + 42 DB, web 105) and `make lint` pass. Browser, cold clean-clone stack with the local model: 14 checks. | The chess.com fetch on a real first sync was not exercised in the browser (pre-seeded games; covered by the API test with a mocked client). The estimate under a busy queue (another player's review or puzzles ahead) is not modelled. |
| 9c | API: 8 new integration tests (recorded request and estimate, same open request, derived status for ready/flagged/failed/writing, done-without-review is failed, estimate from history, seen and tenant isolation, shared job across accounts, regenerate replaces the open request). Worker: revisions, retried job writes once (DB), retry skips the LLM (unit), fixture puzzle (engine). Web: panel states, bell, pill, bridge request. `make test` (API, worker 227 + 37 DB, web 92) and `make lint` pass. Browser, cold clean-clone stack with the local model: 17 checks (no request on load, estimate, one request, header follows it, bell after 21 s, opening clears it, review shown, regenerate keeps the review and announces the new one, fixture puzzle on Train, no console errors). | Hidden-tab polling is not exercised by a test (the interval choice is; the browser check left the page rather than hiding the tab). Flagged reviews were not produced live, so FLAGGED is covered by API and unit tests only. |
| S7 | Unit: 10 new web tests (redirect ×6, hint, unfollow dialog ×2, regenerate dialog, arrow keys ×4 including fast presses, logo, shortcut help, landing replay); 10 of them fail with the fixes reverted. `make test` (API, worker 223 + 35 DB, web 85) and `make lint` pass. Browser, cold clean-clone stack: 21 checks covering logo, `/`, `/login`, `/register` redirects, reload, arrow keys, hint, unfollow modal (focus on Cancel, Escape cancels), sign-out, stale hint, legend, and console errors; all pass after fix A11. | The redirect tests pass without `App.tsx` wiring (they mount the component); the wiring is covered by the browser check only. Touch devices not tested. |
