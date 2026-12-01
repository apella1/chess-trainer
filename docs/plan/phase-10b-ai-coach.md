# Phase 10b: AI coach and integrated analysis

**Goal:** a player can ask the local AI coach why a move is good or bad, about a puzzle, a
practice position, or a moment in their game, and get explanations grounded in engine facts that
are kept for later.
**Depends on:** Phases 9c and 10.
**Status:** done (2026-12-01). Inventory items 2.2, 2.3, and A1 in
[`improvement_plan.md`](../improvement_plan.md). Absorbs Phase 12d (LLM puzzle hints). Decisions:
[ADR 0022](../adr/0022_ai_coach.md) (coach) and [ADR 0023](../adr/0023_server_judged_puzzles_and_hints.md)
(server-judged puzzles and hints), made under the owner's delegation.

## Deliverables
- **Integrated analysis in the game view (web):** the move list, board, eval chart, engine line,
  and review become one view. A short "How to use analysis" guide is shown on first visit and is
  reachable from a help icon. Selecting any move shows the engine's best move and line for that
  position next to the move played.
- **Explanation facts (worker):** for a position, the engine pipeline computes the facts an
  explanation needs and the LLM may use: best move and line, the played move's line, the
  opponent's threat (the best move if it were the opponent's turn), hanging pieces, material
  balance after each line, the mistake type, and the motif. The LLM never computes these
  (AGENTS rule 5).
- **Coach conversations (API, worker, web):**
  - A chat panel on the game view, the puzzle board, and practice sessions, with one consistent
    component.
  - Conversations are stored per user and per context (game and ply, or puzzle) and reopened
    from the same place.
  - Each answer is generated from the stored facts for that context plus the conversation, and is
    validated like reviews: moves and evaluations must appear in the facts. Failed answers are
    stored as flagged and shown with a notice (AGENTS rule 5).
  - Answers are requested through the queue and shown in place: the panel shows the question's
    status and an estimate and polls until the answer is stored. They take seconds, so they are
    not added to the header bell (ADR 0022 §5).
- **Retry and hints (web, API):** "Try again" from any position (**Find a better move** on any
  game move where the engine's move was not played; **Try Again** on Train; **Practice it again**,
  not recorded, in sessions); a hint endpoint that returns only the square of the piece to move,
  and server-side judging, so the solution never reaches the browser before the attempt (A1).

## Out of scope
- Cloud LLMs (the model stays local, `local-only` decision).
- Lessons and opening courses (Phase 10c).

## Decisions (ADR 0022, ADR 0023)
- Conversation storage: `coach_threads` and `coach_messages` (V19), one conversation per account
  and context, never deleted; every answer records its facts, model, prompt version, and
  validation status.
- Grounding: moves written in notation and evaluation numbers must come from the facts; three
  tries, then stored `flagged` with a notice.
- Engine facts: one job kind, `coach_answer`, builds the facts (stored lines plus a depth-12 threat
  search) and the answer in one job. Contexts are game plies and puzzles; variations the player
  explores are out of scope.
- Latency: request and wait in place (no streaming: validation needs the whole answer); coach
  answers are claimed first.

## Contract changes
- V19: `coach_threads`, `coach_messages` (`data_model.md`).
- `GET /api/coach/thread`, `POST /api/coach/questions`, `GET /api/puzzles/{id}/hint`; the attempt
  endpoint judges and returns `solutionUci`; `/solution` is a 409 before an attempt; game moves
  gain `pvUci` (`api_design.md`).
- Job kind `coach_answer`, claimed first (`job_queue.md`, `worker.md`). Facts and answer come from
  one job, so there is no separate facts job.
- `llm.COACH_PROMPT_VERSION` (`c1`) and `coach.COACH_FACTS_VERSION` (`f1`) (`llm_reviews.md`).

## Tests
- Worker: facts for fixture positions (threat, hanging pieces); an answer naming a move not in the
  facts is flagged; a retried job does not duplicate a message.
- API: conversations are tenant-isolated; the hint response contains no destination square.
- Web: the chat panel restores history in the game, puzzle, and session views.

## Demo
1. Open a game at a blunder. Ask "Why is my move bad?" and read an answer that names the threat.
2. Leave and return: the conversation is still there.
3. In a session, ask the coach about a puzzle, then try again.

## Acceptance checks
- [x] Every answer states only moves and evaluations present in the stored facts, or is flagged.
  `llm.validate_coach_answer` with 10 grounded and ungrounded cases, retry-then-flag and outage
  tests (`test_coach.py`). Live: every answer from `qwen3:8b` in the probe (4) and the browser
  runs passed validation as `ok`, with prompt `c1` and facts `f1` stored on the row.
- [x] Conversations persist per game position and per puzzle, and only their owner can read them.
  `CoachIntegrationTest` (another account gets 404; one answer per question in `test_db.py`).
  Browser: the conversation is there after leaving and coming back; a second account's
  `GET /api/coach/thread` is 404.
- [x] The same chat component is used in the game, puzzle, and session views. `CoachPanel` in
  `GameDetailPage` and `PuzzleBoard` (Train and sessions); browser checks in all three.
- [x] Hints never send the solution move to the browser. `PuzzleAttemptIntegrationTest` (hint is
  the square only, `/solution` 409 before an attempt, the server ignores a client `solved`);
  `PuzzleBoard.test.tsx` (no solution request; fails on the old board). Browser: the hint
  response is `{puzzleId, square}`, and no `/solution` request happens before the attempt.

## Known limits
- Grounding covers moves and numbers, not reasoning: an answer can name only facts' moves yet
  explain them loosely (seen live: "misses a capture of the knight on e5" for Nxc6). Richer
  facts (the motif of each line) are the next lever.
- Variations the player explores are not covered (ADR 0022 §1).
