# Phase 22: Pluggable AI models, local by default, hosted opt-in

**Goal:** reviews and coach answers can use any model, local or (opt-in) hosted, with the board
given to the model and wrong board claims caught.
**Depends on:** Phase 4 (reviews), Phase 10b (coach, ADR 0022), Phase 21.
**Status:** Done, 2026-12-06 (ADR 0043).

## Deliverables
- **Worker:**
  - providers `ollama` and `openai` (OpenAI-compatible) in `llm.py`;
  - `LLM_*` settings, with remote servers blocked unless allowed;
  - a separate coach model;
  - board facts in coach and review facts;
  - validation of piece-and-square claims;
  - `llm*` heartbeat fields;
  - `make llm-eval`.
- **API:** `/api/status` reports `ai` in place of `ollama`.
- **Web:** the Status page's "AI model" row: provider, model, host, and whether data leaves the
  machine.
- **Docs:** `llm_reviews.md`, `worker.md`, `api_design.md`, `.env.example`, README.

## Out of scope
- Choosing a model in the app UI, or storing API keys in the database.
- Fine-tuning a chess model.
- Providers that are not OpenAI-compatible (native SDKs).

## Contract changes
- **`/api/status`:** `ollama` is replaced by `ai: {status, provider, model, coachModel,
  host, remote, detail}`, and `status` can now be `blocked`.
- **Env vars:** `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_COACH_MODEL`, `LLM_API_KEY`
  and `LLM_ALLOW_REMOTE`.
- **Make target:** `llm-eval`.

## Tests
- **Worker (no network):**
  - provider requests for Ollama and OpenAI-compatible servers, the 400 fallback and fenced
    JSON;
  - remote detection and blocking;
  - the config defaults;
  - the position text;
  - piece-claim validation;
  - heartbeat details.
- **API:** the status mapping for each state.
- **Web:** the Status page row.

## User guide
- **Troubleshooting:** the "AI model" row, and what **blocked** means.
- **Games:** the AI review checks its claims against the board.
- **The coach:** answers are checked the same way; the flagged notice now names piece positions.
- Added: "The AI model row" and the coach in "No AI review" (Troubleshooting); the fact-check
  tip (Games).

## Demo
1. Default: Status shows "AI model: ok, ollama · qwen3:8b, on this computer".
2. Point `LLM_PROVIDER=openai`, `LLM_BASE_URL=http://host.docker.internal:1234/v1` and
   `LLM_MODEL=…` at LM Studio, then `docker compose up -d worker`. Reviews now use it.
3. Set a hosted URL without `LLM_ALLOW_REMOTE`: Status says **blocked**. Allow it, and Status
   names the host.
4. `make llm-eval` before and after a switch compares the two models.

## Acceptance checks
- [x] Reviews and coach answers work through both providers; an old `.env` behaves as before.
  - Verify stack, `LLM_PROVIDER=openai` against Ollama's OpenAI-compatible `/v1`: Status
    **ok**, and a one-case `llm-eval` gave 4 of 4 answers valid on the first try.
  - The live stack runs with no `LLM_*` set (the old `.env`): `ai.status` **ok**,
    `ollama · qwen3:8b`.
- [x] Nothing reaches a remote server unless `LLM_ALLOW_REMOTE=true`, and Status shows it.
  - Verify stack with `LLM_BASE_URL=https://api.openai.com/v1`: `ai.status` **blocked**, with the
    host named and nothing sent.
  - `test_providers.py` checks that a blocked config never calls httpx.
- [x] Wrong piece claims are flagged; the facts carry the board; versions bumped.
  - `test_board_grounding.py` covers piece claims and side claims ("Black can play Bxd8").
  - Versions: review `v4`, coach `c3`, facts `f4`.
- [x] `make llm-eval` runs against the live model.
  - qwen3:8b: 20 of 20 answers valid on the first try, 3.9 s per answer on average, after the
    side rule (95% before it).
  - Reading the answers still shows chess errors no check catches ("e3 develops a knight").
- [x] `make test`, `make lint`, cold start, deployed; docs and guide updated.
  - `make test`: 348 worker, 300 web, API, scripts, at `9b3c2ca`.
  - After the side rule: `make test-worker` 358 passed, ruff clean, `make test-scripts` passed.
  - Cold start: clean clone at `9b3c2ca` on the isolated network, all six services healthy.
  - Deployed with `make prod-up`; the worker was rebuilt at `fd925aa`.
