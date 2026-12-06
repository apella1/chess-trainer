# LLM Game Reviews

## Purpose

After a game is analyzed, the worker generates a written review with an AI model: by default a
local one through Ollama, or any OpenAI-compatible server (ADR 0043, "Models and providers").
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

## Models and providers (ADR 0043)

Default: Ollama with `qwen3:8b` (fallback `llama3.1:8b`). Any model can be used without a code
change: set the `LLM_*` variables in `.env` (`docs/worker.md` lists them) and run
`docker compose up -d worker`.

- **`LLM_PROVIDER=ollama`** (default): `{LLM_BASE_URL or OLLAMA_URL}/api/chat`, as below.
- **`LLM_PROVIDER=openai`**: any OpenAI-compatible server at `{LLM_BASE_URL}/chat/completions`.
  - The schema goes as `response_format: {type: "json_schema", json_schema: {name, schema,
    strict: false}}`.
  - A 400 reply repeats the call once without it, and the reply is parsed even inside a code
    fence (`providers.py`).
  - On this machine: LM Studio (`http://host.docker.internal:1234/v1`), llama.cpp's
    `llama-server`, vLLM. Hosted: OpenAI, OpenRouter (most vendors' models), and others.
- **`LLM_COACH_MODEL`** gives the coach its own model (empty: the review model).
- **Remote servers.** A server that is not this machine, a private address or a Compose service
  gets nothing unless `LLM_ALLOW_REMOTE=true`. The Status page shows **blocked** until then and
  names the host once allowed. A remote server is health-checked every 5 minutes.
- **The stored model.** The `model` stored on reviews and answers is the model name used.
- **Comparing models.** `make llm-eval` asks the configured models fixed questions about
  `fixtures/llm_eval/cases.json` and reports how many answers pass validation, on the first try
  and in the end, and how long they take. Run it before and after a switch; `ARGS="--out
  /out/qwen3.json"` keeps every answer in `llm-eval-results/qwen3.json` (git-ignored). It needs the model running and is not part of `make test`.

For qwen3 on Ollama, thinking mode is disabled (`think: false` in the request). Verify the
current Ollama request field name against official docs if this changes.

## The LLM Never Computes Chess Facts

The worker builds a structured facts package from Stockfish output and passes it to the LLM.
The LLM receives only:
- Game result, player colors, ratings, opening name, time control
- Per-phase mistake counts
- The user's top mistakes (up to 5, all of them sent to the model), each with: ply, SAN played,
  best SAN (computed from the engine's best UCI move with python-chess), FEN before, the
  position before in words (each side's pieces by square, `boardtext.py`, ADR 0043 §4), mistake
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
6. Piece claims (ADR 0043 §4).
   - **What is checked.** Every "<colour> <piece> on/at/from <square>" in the prose ("the black
     knight on e5", "White's bishop at c4", "your rook on a1").
   - **The rule.** That piece must stand on that square, in that colour if one is named, in one
     of these positions:
     - a key moment's position before the move;
     - after the move played;
     - after the best move.
   - **Why.** This catches the colour and square mix-ups small models make.
   - **Side claims.** "<colour> plays/answers/takes/should have played <move>" is flagged when
     only the other side plays that move: the key moment's move played and best move, or, for
     the coach, the move played and the engine lines. A move not in the facts is left to the
     move rule.

On failure, try again, up to `MAX_REVIEW_ATTEMPTS` (3) model calls in total. Network errors and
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
same provider (`llm._chat`, with `LLM_COACH_MODEL`) with its own prompt and schema,
`{"answer": "..."}`.

- **Facts** (`coach.py`, `COACH_FACTS_VERSION`): for a move, the move played, its classification
  and win percentages, the engine's best move and line and the best reply to the move played
  (SAN, from the current run's `pv_json`), and the mistake type. For a puzzle, the solution,
  themes, and the source move. For both, computed in the job: the opponent's threat (Stockfish at
  depth 12 with the move passed), hanging pieces, and material balance. Since `f3`, the positions
  in words and their FENs: before and after the move, or the puzzle's position. Since `f4`, each
  line also as `*_by_side` text ("black Nxd5, white Bxd8"), so the model knows who plays each
  move. The facts are stored on the answer.
- **Messages**: the system prompt with the facts as JSON, the last 6 messages of the conversation,
  then the question.
- **Validation** (`llm.validate_coach_answer`): every move written in notation (piece moves and
  captures, pawn captures, castling, promotions, numbered moves such as `12.e4`) must be one of
  the facts' moves; bare squares are allowed. Evaluation numbers follow the review rule (no
  signed scores or centipawns; percentages within 0.5 of a fact). Piece claims follow review rule 6,
  against the positions before and after the move and along the engine lines (or the puzzle
  position and its solution), and so do side claims. At most 1,200 characters.
- **Attempts**: up to `MAX_COACH_ATTEMPTS` (3). After three invalid outputs the last is stored
  `flagged` and shown with a notice; with no output at all nothing is stored and the job retries.
- **Versioning**: `llm.COACH_PROMPT_VERSION` (`c3` since ADR 0043) is stored on every answer;
  bump it when the coach prompt or schema changes.

## Ollama Connectivity (the default provider)

Ollama runs on the host machine, not in Docker. Containers reach it at:
`http://host.docker.internal:11434`

This is because Docker on macOS cannot use the Apple GPU. Running Ollama natively gives it
full access to Apple Silicon's GPU/Neural Engine.

The worker checks the AI model server on every heartbeat (a remote one every 5 minutes) and
reports provider, models, host, and readiness in the heartbeat `details` (`llm*` fields). The API
turns them into `ai` in `/api/status`, the Status page's **AI model** row.
