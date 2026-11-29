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
- Planned in S5: `test_llm.py` with recorded valid output and deliberately corrupted outputs
  (wrong ply, wrong SAN, invented evaluation numbers, too many key moments, over-long text).

## Demo
1. Open any analyzed game and read its review.
2. Click **Regenerate**. A new review appears once the job finishes.

## Acceptance checks
- [ ] Every analyzed game has a stored review. Not verified at scale; failures are stored as
      `flagged`.
- [x] Changing `OLLAMA_MODEL` requires no code change.
- [ ] A test verifies that deliberately corrupted LLM output is rejected by validation. There is
      no test yet (S5), and validation is weaker than the spec (F7, S6).
- [x] The facts package holds only the user's own mistakes (fixed `dc39e31`).
- [x] The prompt version is recorded correctly under Compose: it comes only from
      `llm.REVIEW_PROMPT_VERSION` (F8; `tests/test_prompt_version.py`).
