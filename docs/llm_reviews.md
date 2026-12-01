# LLM Game Reviews

## Purpose

After a game is analyzed, the worker generates a written review using a local LLM via Ollama.
The review turns dry engine numbers into plain-English coaching feedback tailored to a ~1100
rated player.

## Why a Local LLM

- No data leaves the machine. Chess games are personal.
- No API costs or rate limits.
- The model can stay loaded between games using Ollama's `keep_alive` parameter, making
  batch processing fast.
- Reviews are generated on demand, only for games the user opens (ADR 0014), so Ollama time is
  spent only on reviews someone reads.
- If the model produces invalid output, the review is stored with `validation_status = flagged`
  rather than crashing the pipeline. If the model is unreachable, the job is retried (F26).
  Analysis and puzzles are not blocked by review generation.

## Model

Default: `qwen3:8b`  
Fallback: `llama3.1:8b`  
Configurable via `OLLAMA_MODEL` environment variable. No code change needed to switch models.

For qwen3, thinking mode is disabled (set `thinking: false` in the request). Verify the
current Ollama request field name against official docs if this changes.

## The LLM Never Computes Chess Facts

The worker builds a structured facts package from Stockfish output and passes it to the LLM.
The LLM receives only:
- Game result, player colors, ratings, opening name, time control
- Per-phase mistake counts
- The user's top mistakes (up to 5, all of them sent to the model), each with: ply, SAN played,
  best SAN (computed from the engine's best UCI move with python-chess), FEN before, mistake
  type, win-percentage loss, and clock remaining

The LLM writes prose. It does not compute evaluations, find best moves, or invent chess
variations. Its output is validated against the facts it received.

## Request Parameters

```json
{
  "model": "qwen3:8b",
  "messages": [{ "role": "user", "content": "..." }],
  "stream": false,
  "format": { ... },
  "options": { "temperature": 0.3 },
  "keep_alive": "10m",
  "think": false
}
```

Temperature is kept low (≈ 0.3) for consistent, factual output.

## Output Schema

The LLM is asked to return structured JSON:

```json
{
  "summary": "string (2-3 sentences overview)",
  "result_explanation": "string (why the game was won/lost/drawn)",
  "key_moments": [
    {
      "ply": 23,
      "san": "Nd4",
      "what_happened": "string",
      "better_move": "Nf4",
      "lesson": "string"
    }
  ],
  "strengths": ["string"],
  "habit_to_fix": "string (single most important habit)",
  "practice_suggestion": "string"
}
```

## Validation Rules

After receiving the LLM response:

Implemented in `validate_review()` in `worker/src/worker/llm.py`. The limits are named constants
there; change them and this list together. Tests: `worker/tests/test_llm_validation.py`.

1. Every `ply` in `key_moments` must exist in the facts package.
2. Each key moment's `san` must equal the move played at **that** ply, and `better_move` must
   equal that ply's `best_san`. Check, mate, and annotation marks (`+ # ! ?`) are ignored when
   comparing, so `Nf4+` matches `Nf4`.
3. Text length limits: `summary` ≤ 600 chars (`MAX_SUMMARY_CHARS`); each
   `key_moments[].lesson` and `key_moments[].what_happened` ≤ 400 chars
   (`MAX_KEY_MOMENT_TEXT_CHARS`).
4. No engine evaluation numbers that are not in the facts, in any prose field (summary,
   explanation, strengths, habit, suggestion, key moment text). Flagged:
   - signed scores such as `+1.5` or `-2`,
   - any centipawn figure (`250 centipawns`, `180 cp`), since centipawns are never sent,
   - percentages that are not within 0.5 of a facts `win_pct_loss` (`PERCENT_TOLERANCE`).
   Plain numbers such as ratings and move numbers are allowed.
5. `key_moments` must have between 1 and 5 entries (`MAX_KEY_MOMENTS`). Exception: a game with
   no user mistakes has nothing to discuss, so 0 key moments is valid there.

On failure, try again, up to `MAX_REVIEW_ATTEMPTS` (3) Ollama calls in total. Network errors and
invalid output count toward the same limit, with no hidden inner retry. After the third failure,
store the last output received with `validation_status = flagged`. The pipeline is never blocked.

If **no** call returned any output (Ollama down or unreachable), nothing is stored: the handler
raises `llm.ReviewUnavailableError`, and the claim loop retries the job with its usual backoff
(0 s, 5 min, 30 min), then marks it `failed` with `last_error` (F26). An outage is not a review.
Requeue failed reviews with `POST /api/games/{id}/review/regenerate`. Empty rows left by outages
before F26 do not count as reviews (`db.review_exists`), and the next review replaces them.

## Prompt Versioning

`llm.REVIEW_PROMPT_VERSION` is a code constant next to the prompt it describes, and it is stored
on every `game_reviews` row alongside the model name. It is deliberately **not** an env var: an
env default once overrode it, so reviews were stamped `v1` although the `v2` prompt produced them
(F8). The 20 rows labelled `v1` on 2026-11-29 are such reviews, and are left as they are. Bump the
constant whenever the prompt, the schema, or the facts sent change. This means:
- Changing the prompt creates new reviews without deleting old ones.
- You can compare output across prompt versions for the same game.
- The regenerate endpoint (`POST /api/games/{id}/review/regenerate`) enqueues a new job that
  will produce a new `game_reviews` row under the current prompt version.

## Coach Answers (ADR 0022)

The AI coach answers a player's question about one move in a game or one puzzle. It uses the
same Ollama call (`llm._chat`: JSON `format` schema, temperature 0.3, `think` off for qwen3) with
its own prompt and schema, `{"answer": "..."}`.

- **Facts** (`coach.py`, `COACH_FACTS_VERSION`): for a move, the move played, its classification
  and win percentages, the engine's best move and line and the best reply to the move played
  (SAN, from the current run's `pv_json`), and the mistake type. For a puzzle, the solution,
  themes, and the source move. For both, computed in the job: the opponent's threat (Stockfish at
  depth 12 with the move passed), hanging pieces, and material balance. The facts are stored on
  the answer.
- **Messages**: the system prompt with the facts as JSON, the last 6 messages of the conversation,
  then the question.
- **Validation** (`llm.validate_coach_answer`): every move written in notation (piece moves and
  captures, pawn captures, castling, promotions, numbered moves such as `12.e4`) must be one of
  the facts' moves; bare squares are allowed. Evaluation numbers follow the review rule (no
  signed scores or centipawns; percentages within 0.5 of a fact). At most 1,200 characters.
- **Attempts**: up to `MAX_COACH_ATTEMPTS` (3). After three invalid outputs the last is stored
  `flagged` and shown with a notice; with no output at all nothing is stored and the job retries.
- **Versioning**: `llm.COACH_PROMPT_VERSION` (`c1`) is stored on every answer; bump it when the
  coach prompt or schema changes.

## Ollama Connectivity

Ollama runs on the host machine, not in Docker. Containers reach it at:
`http://host.docker.internal:11434`

This is because Docker on macOS cannot use the Apple GPU. Running Ollama natively gives it
full access to Apple Silicon's GPU/Neural Engine.

The worker checks Ollama reachability on startup and reports it in the heartbeat `details`
field, which appears on the Status page.
