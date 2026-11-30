# Phase 10b: AI coach and integrated analysis

**Goal:** a player can ask the local AI coach why a move is good or bad, about a puzzle, a
practice position, or a moment in their game, and get explanations grounded in engine facts that
are kept for later.
**Depends on:** Phases 9c and 10.
**Status:** planned. Inventory items 2.2, 2.3, and A1 in [`improvement_plan.md`](../improvement_plan.md).
Absorbs Phase 12d (LLM puzzle hints).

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
  - Answers are requested and delivered with Phase 9c's request and notification flow when they
    take longer than a few seconds.
- **Retry and hints (web, API):** "Try again" from any position; a hint endpoint that returns
  only the square of the piece to move, so the solution never reaches the browser (A1).

## Out of scope
- Cloud LLMs (the model stays local, `local-only` decision).
- Lessons and opening courses (Phase 10c).

## Open decisions (ADRs before building, AGENTS rules 2 and 9)
- Conversation storage: tables, retention, and versioning of answers (prompt version per answer).
- Grounding and validation of free-form answers: what counts as a claim, and how moves and
  evaluations in an answer are checked against the facts.
- Engine facts for arbitrary positions (any ply or a variation the user explores): a new job
  kind, and its latency budget.
- Latency on the local model: streaming or request-and-notify.

## Contract changes
- Conversation tables (additive migration, `data_model.md`).
- Endpoints for conversations, messages, explanation facts, and the hint (`api_design.md`).
- A job kind for explanation facts and one for coach answers (`job_queue.md`, `worker.md`).
- `llm.py` gains a coach prompt with its own version constant.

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
- [ ] Every answer states only moves and evaluations present in the stored facts, or is flagged.
- [ ] Conversations persist per game position and per puzzle, and only their owner can read them.
- [ ] The same chat component is used in the game, puzzle, and session views.
- [ ] Hints never send the solution move to the browser.
