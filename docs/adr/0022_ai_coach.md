# ADR 0022: AI coach: conversations, facts, grounding, and latency

## Status
Accepted (2026-12-01, Phase 10b). The owner asked for the coach's open decisions to be made and
documented ("make optimal decisions for the ai coach with the decisions properly documented").
Amends ADR 0014 (claim order).

## Context
Phase 10b lets a player ask the local model why a move is good or bad, about a moment in their
game or about a puzzle, and keep the conversation. The phase file left four decisions open:
conversation storage, grounding and validation of free-form answers (AGENTS rule 5), engine facts
for arbitrary positions, and latency on the local model (`qwen3:8b` on the host; a review takes a
median 17 s; one worker runs jobs one at a time).

What already exists: every ply of an analyzed game has a stored evaluation in its current run
(`move_evals`: win percentages, best move, and up to three engine lines of 10 moves, `pv_json`);
reviews are validated against a facts package and stored `flagged` when they fail (`llm.py`);
review requests derive their status from the job (ADR 0020).

## Decision

### 1. Contexts: a game position or a puzzle
- A conversation is about exactly one context: **a move in a game** (`game_id`, `ply`: the move
  played at that ply, with the position before and after it) or **a puzzle** (`puzzle_id`).
- One conversation per account and context. Opening the same move or puzzle again shows it.
- Variations the player explores on their own (moves that are not in the game) are out of scope:
  their facts would need a new engine search per question, and the stored analysis covers what
  a player at this level asks about most, their own moves.
- **A puzzle conversation opens only after the account has attempted the puzzle.** The puzzle's
  facts contain its solution; letting the coach talk before the attempt would give it away
  (the same reason as ADR 0023).

### 2. Storage (V19), kept forever
- `coach_threads`: `id`, `account_id` (cascade), `game_id` + `ply`, or `puzzle_id` (a CHECK
  allows exactly one context), `created_at`. Unique per account and context (partial indexes).
- `coach_messages`: `id`, `thread_id` (cascade), `role` (`user` or `coach`), `body`, `reply_to`
  (the question a coach message answers; unique, so a question gets one answer), `job_id`
  (`ON DELETE SET NULL`), and for answers `facts_json`, `model`, `prompt_version`, and
  `validation_status` (`ok` or `flagged`), `created_at`.
- Nothing is deleted or edited (AGENTS rule 11). Asking again adds messages; every answer records
  the prompt version and the facts it was checked against.

### 3. Facts are computed per answer by the engine pipeline
A new job kind, **`coach_answer`** (payload `{"message_id": ...}`), builds the facts and then asks
the model, in one job, so there is one queue wait, not two.
- **Game move** (from the current run): the side to move and whether it is the player's move;
  the move played (SAN), its classification and win percentage before, after, and lost; the
  engine's best move and line (SAN, from `pv_json`); the opponent's best reply to the move played
  and its line (the next ply's stored best line); the mistake type and tags if it is a mistake.
- **Puzzle**: the position, side to move, solution line (SAN), themes, and the source mistake
  (move played and win percentage lost) when there is one.
- **Computed in the job, for both**: the opponent's threat (Stockfish on the position with the
  move passed to the other side, depth `COACH_THREAT_DEPTH` = 12, about a second), pieces left
  hanging (attacked and undefended, or attacked by a cheaper piece; each named with its colour,
  "black queen on e2") for both sides before and after the move, whether the mover was in
  check, and material balance before the move and at the end of each line.
- The facts are stored on the answer (`facts_json`) with `COACH_FACTS_VERSION`.

### 4. Grounding and validation
The model gets the facts, the last 6 messages of the conversation, and the question, and must
return `{"answer": "..."}` (Ollama `format` schema), at most 1,200 characters.
`llm.validate_coach_answer` rejects an answer when:
- it names a **move** that is not in the facts. Moves are recognised by notation: piece moves
  and captures (`Nf3`, `Bxe2`, `exd5`), castling, promotions, and numbered moves (`12.e4`,
  `12...e5`). A bare square such as "e4" is read as a square, not a move; the prompt tells the
  model to say "the knight on f3" for pieces, so piece-plus-square labels are not used for
  anything but moves;
- it states an **evaluation number** that is not in the facts: the review rule (signed scores and
  centipawns never; percentages only within 0.5 of a fact's win percentage);
- it is empty or longer than the limit.

As with reviews: at most 3 calls; if every output fails, the last one is stored `flagged` and
shown with a notice; if Ollama never answers, nothing is stored and the job is retried (F26).
`llm.COACH_PROMPT_VERSION` starts at `c1`.

### 5. Latency: request and wait in place, never streamed
- Asking stores the question and queues `coach_answer`. The answer is shown when the job is done;
  the panel polls the conversation while a question is open (every 2 s, and every 15 s in a
  hidden tab, `POLLING.COACH` and `COACH_HIDDEN`) and shows an estimate from recent `coach_answer` durations (ADR 0020's formula).
- **No streaming.** Validation needs the whole answer before anyone sees it (AGENTS rule 5);
  streaming would show unvalidated text, and would need a push channel from the worker.
- **Claim order** (amends ADR 0014): `coach_answer`, `review_game`, `generate_puzzles`,
  `analyze_game`. A player is waiting on the answer, and it is the shortest LLM job.
- One open question per conversation: asking again while one is open is a `409`.
- The question's status is derived like a review request's (ADR 0020 §1): queued, writing,
  answered, flagged, or failed. A failed question offers **Ask again**.
- Answers are not added to the header bell. They take seconds, the player is usually still on the
  panel, and a player who leaves finds the answer in the same place. The bell stays a review list.

### 6. One component everywhere
`CoachPanel` (web) is the same in the game view, Train, and sessions. In the game view it follows
the selected move; on a puzzle board it appears after the attempt is judged.

## Rationale
- One job per answer keeps the queue wait to one and makes the job idempotent in one place (the
  unique `reply_to`).
- Per-answer facts cost about a second of engine time and stay correct after a re-analysis;
  caching them on the conversation would go stale when the current run changes.
- Checking moves by notation catches the failure that matters (a move the engine never
  suggested) without forbidding square names, which explanations need.

## Consequences
- V19 adds two tables (after `make backup`); `data_model.md` changes.
- New job kind `coach_answer` (`job_queue.md`, `worker.md`); new config constant, no new env var.
- New endpoints under `/api/coach` (`api_design.md`, `web/src/types`).
- `GET /api/games/{id}` moves gain the engine line (`pvUci`), so the game view can show it.
- A coach answer can wait behind a running analysis (at most one game, about 16 s).
