# ADR 0043: Pluggable AI models, local by default, hosted opt-in

## Status
Accepted (2026-12-05). The owner asked for it: "the ai review should also be developed to allow
quick plug and play with any models". They also chose "Local and hosted, opt-in" when asked
whether hosted APIs may be used. Phase 22.

## Context
- **Ollama only.** Reviews and coach answers call Ollama's `/api/chat`, with `OLLAMA_URL` and
  `OLLAMA_MODEL` (ADR 0003, ADR 0022).
- **Other servers are not reachable.** LM Studio, llama.cpp and vLLM cannot be used, nor a
  stronger hosted model.
- **The status is Ollama-specific.** The Status page and its API (`ollama` in
  `/api/status`) are named after Ollama.
- **Wrong board facts.** The owner reports that qwen3:8b gets the board wrong: it mixes up whose
  pieces are where and names moves that are not legal.
  - The validator already rejects moves that are not in the facts (ADR 0022 §4). It does not
    check claims such as "the white knight on e5".
  - The model is never told which pieces stand where.
- **No ready-made local chess model.** There is no chess-tuned local model that writes coaching
  prose well. Small chess models exist, such as ChessGPT (2023) and research models whose weights
  are unconfirmed. Grounding and validation help every model, so they come first.

## Decision

### 1. Two protocols
`llm.py` talks to a **provider** chosen by `LLM_PROVIDER`:
- **`ollama`** (default): `/api/chat` with the JSON schema in `format`, unchanged.
- **`openai`**: any OpenAI-compatible server, at `{LLM_BASE_URL}/chat/completions`.
  - The schema is sent as `response_format: {type: "json_schema", json_schema: {name, schema,
    strict: false}}`.
  - If the server rejects `response_format` (HTTP 400), that call is repeated once without it,
    and the prompt's request for JSON does the rest.
  - The reply is parsed even when wrapped in a code fence.
  - Covers LM Studio, llama.cpp's server, vLLM and LocalAI on your machine, and hosted
    services: OpenAI, OpenRouter (which serves most vendors' models), Groq and others.

### 2. Configuration
In `config.py`, `docker-compose.yml`, `.env.example` and `docs/worker.md`, with the same
defaults:

| Variable | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` | `ollama` | `ollama` or `openai` |
| `LLM_BASE_URL` | empty | The server; empty means `OLLAMA_URL` for Ollama |
| `LLM_MODEL` | empty | The model for reviews; empty means `OLLAMA_MODEL` |
| `LLM_COACH_MODEL` | empty | The model for coach answers; empty means `LLM_MODEL` |
| `LLM_API_KEY` | empty | Sent as a Bearer token when set |
| `LLM_ALLOW_REMOTE` | `false` | Must be `true` before anything is sent off this machine |

- **Existing setups keep working.** An existing `.env` with only `OLLAMA_URL` and
  `OLLAMA_MODEL` behaves exactly as before.
- **Changing models** is an edit to `.env` and `docker compose up -d worker`.

### 3. Hosted is opt-in, and visible
- **What counts as remote.** A server is remote unless its host is:
  - `localhost`, `host.docker.internal`, or a loopback or private address;
  - a `.local` or `.internal` name;
  - a single-label name (a Compose service).
- **Remote is blocked by default.** Calls to a remote server are refused unless
  `LLM_ALLOW_REMOTE=true`. The Status page then shows **blocked**, and says which setting
  allows it.
- **When allowed,** Status names the host the facts are sent to. The guide and the licenses page
  say that reviews and coach answers then leave the machine and may cost money. The default
  stays local and free.
- **What a hosted model receives.** Only what the local model receives: the facts package and,
  for the coach, the conversation. That includes opponent usernames in review facts.
- **Health checks for a remote server** run every 5 minutes, not every heartbeat, so a hosted
  account is not polled constantly.

### 4. Board grounding
- **The facts describe the board.** The coach's facts and each review key moment carry the
  position in words: each side's pieces by square, and the side to move.
  - Coach facts: before and after the move, or the puzzle position.
  - Reviews: the position before each key moment.
- **The prompts say** to name a piece only with a square it stands on in those positions.
- **A new validation rule** checks every claim such as "the black knight on e5" or "the bishop on
  c4" in the prose. The piece must stand on that square, in that colour if one is given, in a
  position of the facts:
  - before or after the move;
  - along the engine lines;
  - for reviews, before or after each key moment.
  A claim that matches none of them flags the output, which is retried and then stored as
  flagged (AGENTS rule 5).
- **Versions bump:** `REVIEW_PROMPT_VERSION` v4, `COACH_PROMPT_VERSION` c2, `COACH_FACTS_VERSION`
  f3.

### 5. Status
- **The API changes.** `/api/status` replaces `ollama` with
  `ai: {status, provider, model, coachModel, host, remote, detail}`.
  - `status` is one of `ok`, `down`, `model_not_ready`, `blocked` or `unknown`.
  - The worker's heartbeat reports `llm*` fields in place of `ollama*`.
- **The Status page row** is "AI model".

### 6. Comparing models
- **`make llm-eval`** runs a fixed set of positions and questions through the configured
  provider.
  - The cases live in `fixtures/llm_eval/`. They are built from public moves, with no personal
    data, and the engine computes their facts at run time.
  - It reports, per question, whether the first answer passed validation, how many attempts it
    took, the time, and the validation errors.
- **It needs a running model** and is never part of `make test` (AGENTS rule 6). Run it before
  and after switching models.

## Rationale
- **The OpenAI-compatible API is the common protocol.** Every local server and most hosted
  services speak it, so one client reaches nearly every model with no new dependency (httpx is
  already used).
- **Grounding and checking beat swapping models.** A bigger or chess-tuned model still makes
  board mistakes. Giving every model the board and rejecting wrong claims fixes the reported
  problem for whichever model is chosen.
- **The opt-in lives in configuration, not a UI.** There are no keys in the database and no new
  endpoint. The owner runs the stack, and the Status page shows what is in use.

## Consequences
- **Six new env vars,** no new dependency, table or job kind.
- **One API contract change:** `/api/status`. The web types and the Status page change with it.
- **Fewer answers may pass.** Answers that make wrong piece claims are flagged that were stored
  as `ok` before. That is the point. `make llm-eval` shows how a model does.
- **Sources** (checked 2026-12-05):
  - OpenAI structured outputs: <https://developers.openai.com/api/docs/guides/structured-outputs>.
  - LM Studio: <https://lmstudio.ai/docs/developer/openai-compat/structured-output>.
  - llama.cpp's grammar notes:
    <https://github.com/ggml-org/llama.cpp/blob/master/grammars/README.md>.
  - OpenRouter: <https://openrouter.ai/docs/guides/features/structured-outputs>.
  - Support varies by model and server version, hence the fallback in §1.
