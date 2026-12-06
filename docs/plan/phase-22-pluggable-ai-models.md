# Phase 22: Pluggable AI models, local by default, hosted opt-in

**Goal:** reviews and coach answers can use any model, local or (opt-in) hosted, with the board
given to the model and wrong board claims caught.
**Depends on:** Phase 4 (reviews), Phase 10b (coach, ADR 0022), Phase 21.
**Status:** in progress (ADR 0043).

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
- **The coach:** answers are checked the same way.

## Demo
1. Default: Status shows "AI model: ok, ollama · qwen3:8b, on this computer".
2. Point `LLM_PROVIDER=openai`, `LLM_BASE_URL=http://host.docker.internal:1234/v1` and
   `LLM_MODEL=…` at LM Studio, then `docker compose up -d worker`. Reviews now use it.
3. Set a hosted URL without `LLM_ALLOW_REMOTE`: Status says **blocked**. Allow it, and Status
   names the host.
4. `make llm-eval` before and after a switch compares the two models.

## Acceptance checks
- [ ] Reviews and coach answers work through both providers; an old `.env` behaves as before.
- [ ] Nothing reaches a remote server unless `LLM_ALLOW_REMOTE=true`, and Status shows it.
- [ ] Wrong piece claims are flagged; the facts carry the board; versions bumped.
- [ ] `make llm-eval` runs against the live model.
- [ ] `make test`, `make lint`, cold start, deployed; docs and guide updated.
