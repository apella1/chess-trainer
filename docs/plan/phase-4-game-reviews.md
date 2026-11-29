# Phase 4: Local LLM game reviews

**Goal:** every analyzed game has a short, level-appropriate written review grounded in engine
facts.
**Depends on:** Phase 2.
**Status:** built. Acceptance gaps are open (S5 tests, S6 fixes).

## Deliverables
- **DB:** V9 `game_reviews`.
- **Worker:** facts builder (`facts.py`), Ollama client and schema validation with retry
  (`llm.py`), and the `review_game` job (`review.py`). See `llm_reviews.md`.
- **API:** `GET /api/games/{id}/review` and `POST /api/games/{id}/review/regenerate`.
- **Web:** ReviewPanel with summary, key moments, strengths, and the habit to fix, plus a
  regenerate button and a tag showing the model and prompt version.

## Out of scope
- Conversational hints (Phase 12d).

## Contract changes
- Table `game_reviews`.
- The `review_game` job kind.
- The review endpoints.
- Env vars `OLLAMA_URL` and `OLLAMA_MODEL`. The prompt version is the code constant
  `llm.REVIEW_PROMPT_VERSION` (F8).

## Tests
- `worker/tests/test_llm_validation.py`: a valid review, and corrupted ones (wrong ply, SAN from
  another ply, wrong better move, invented evaluation numbers, 0 or 6 key moments, over-long
  text), plus the 3-call limit and best SAN in the facts.
- `worker/tests/test_prompt_version.py`: reviews are stored under `llm.REVIEW_PROMPT_VERSION`.

## Demo
1. Open any analyzed game and read its review.
2. Click **Regenerate**. A new review appears once the job finishes.

## Acceptance checks
- [x] Every analyzed game gets a review: each has a stored review or a queued review job
      (`_enqueue_follow_ups`). Verified on live data 2026-11-29: 7,565 analyzed games, 0 with
      neither. Reviews drain at one per 5 analyses by design (F21). Ollama outages are retried,
      not stored as empty reviews (F26, `test_review_unavailable.py`).
- [x] Changing `OLLAMA_MODEL` requires no code change.
- [x] A test verifies that deliberately corrupted LLM output is rejected by validation, and
      validation matches `llm_reviews.md` (F7; `tests/test_llm_validation.py`).
- [x] The facts package holds only the user's own mistakes (fixed `dc39e31`).
- [x] The prompt version is recorded correctly under Compose: it comes only from
      `llm.REVIEW_PROMPT_VERSION` (F8; `tests/test_prompt_version.py`).
