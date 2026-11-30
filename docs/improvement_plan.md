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
| 1.1 | Going "home" seems to sign you out | Bug (UX) | High | S | — | S7 | Pending |
| 1.2 | Arrow keys: ←/→ previous/next move, ↑/↓ first/last move, in every game view | Bug (UX) | Medium | S | — | S7 | Pending |
| 1.3 | App modals instead of browser confirms (unfollow and any other destructive action) | Improvement | Medium | M | Dialog primitive (Radix, already in the BOM) | S7 | Pending |
| 1.4 | Prominent, consistent calls to action (one button hierarchy) | Improvement | Medium | M | — | S7 | Pending |
| 1.5 | Hints reveal only the piece to move, never the destination | Bug | High | S | — | S7 | Pending |
| 2.1 | Reviews start only when requested, show an estimate, keep running in the background, and notify on completion | Feature change | Medium | L | S7 (components) | 9c | Pending |
| 2.2 | AI conversations about puzzles, practice positions, and reviews, persisted per puzzle and per game | Feature | Medium | XL | 9c | 10b | Pending |
| 2.3 | Analysis integrated into the game view; explanations of why (threats, ideas, why alternatives fail) | Feature | Medium | XL | 10b's grounding | 10b | Pending |
| 2.4 | Remove the header's "Analyzing" and "failed" indicators; show review-request status instead | Improvement | Low | S | 2.1 | 9c | Pending |
| 3.1 | Training ground beyond your own games: master games, openings, themes, structured lessons | Feature | Medium | XL | 10b | 10c | Pending |
| 3.2 | Progressive, resumable opening courses (for example the Ruy Lopez) | Feature | Medium | L | 3.1 | 10c | Pending |
| 3.3 | Recommendations from your games, recurring mistakes, and followed players' games | Feature | Medium | L | 3.1, Phase 11 baselines | 11 | Pending |
| 3.4 | More training themes, ordered by mastery level, with a progression path | Feature | Medium | L | 3.1 | 10c | Pending |
| 4 | Consistency across views (AI patterns, navigation, CTAs, loading states, modals, persisted history) | Cross-cutting | Medium | — | — | All units | Ongoing |

### Additional findings (found while triaging, 2026-11-30)

| ID | Finding | Severity | Unit | Status |
|---|---|---|---|---|
| A1 | The hint fetches the full solution to the browser (`PuzzleBoard.handleHint` calls `fetchPuzzleSolution`), so dev tools reveal it. With 1.5 the board shows only the piece; a server-side hint that never sends the move is decided in 10b (new endpoint, ADR). | Low | S7 (UI), 10b (endpoint) | Pending |
| A2 | 1.1's cause: the app's logo links to `/`, the public landing page, which looks signed out (before Phase 9 it offered only "Create an account" and "Sign in"). The session itself is intact. `/login` and `/register` also show their forms to a signed-in browser. | High | S7 | Pending |
| A3 | No shared button or dialog components: 8 different primary-button class strings in 14 files. Radix is in the BOM but not installed (`frontend.md`). | Medium | S7 | Pending |
| A4 | The eval chart legend ("White winning ←, → Black winning") points the wrong way (Phase 9 follow-up). | Low | S7 | Pending |
| A5 | Puzzles whose source move is no longer an error under classifier `6`/`7` are still served (Phase 8b follow-up). Retiring them must be versioned (AGENTS rule 11). | Medium | 10c | Pending |
| A6 | Review polling stops while the tab is hidden (ADR 0014). That conflicts with "keep running in the background and notify" (2.1). | Medium | 9c | Pending |
| A7 | ↑/↓ scroll the page by default. 1.2 must not steal them while the user is typing or scrolling a list; the handler must be scoped. | Low | S7 | Pending |
| A8 | The landing page's sample replay has no keyboard navigation (same pattern as 1.2). | Low | S7 | Pending |
| A9 | Phase 12d (LLM puzzle hints) overlaps 2.2; Phase 12a (Lichess puzzles, CC0) is the natural source for 3.4's themes. Both moved. | — | 10b, 10c | Done (docs) |

## 3. Progress

Status values: **Pending**, **In progress**, **Done**, **Blocked** (with the reason). Update the
inventory rows above and add a history entry below for every change in status.

| Unit | Status | Blocked on |
|---|---|---|
| S7 | Pending (next) | — |
| 9c | Pending | S7 |
| 10 | Pending | S7, 9c |
| 10b | Pending | 10; owner decisions listed in the phase file |
| 10c | Pending | 10b; owner decisions on content sources |
| 11 | Pending | 10c |

## 4. Implementation history

Newest first. Each entry: date, unit, what changed (commits), decisions taken (with ADR links),
tests and verification, and findings added.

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
