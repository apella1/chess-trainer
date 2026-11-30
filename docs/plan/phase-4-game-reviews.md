# Phase 4: Local LLM game reviews

**Goal:** every analyzed game the user opens gets a short, level-appropriate written review
grounded in engine facts, generated on demand (ADR 0014).
**Depends on:** Phase 2.
**Status:** done (2026-11-29); reviews made on demand 2026-11-30 (ADR 0014).

## Deliverables
- **DB:** V9 `game_reviews`.
- **Worker:** facts builder (`facts.py`), Ollama client and schema validation with retry
  (`llm.py`), and the `review_game` job (`review.py`). See `llm_reviews.md`.
- **API:** `GET /api/games/{id}/review`, `POST /api/games/{id}/review` (on-demand request, ADR
  0014), and `POST /api/games/{id}/review/regenerate`.
- **Web:** ReviewPanel with summary, key moments, strengths, and the habit to fix, plus a
  regenerate button and a tag showing the model and prompt version. It requests the review when
  the game page is visible and has none.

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
- On demand (ADR 0014): `ReviewRequestIntegrationTest` (API), `ReviewPanel.test.tsx` (web),
  `test_claim_order.py` and the claim tests in `test_db.py` (worker).

## Demo
1. Open any analyzed game. With no review yet, the panel shows "Generating…" and the review
   appears, usually within a minute.
2. Click **Regenerate**. A new review appears once the job finishes.

## Acceptance checks
- [x] Opening an analyzed game's page produces its review on demand, and only while the page is
      visible (ADR 0014). Analysis no longer queues reviews. Ollama outages are retried, not
      stored as empty reviews (F26, `test_review_unavailable.py`). Verified live 2026-11-30:
      `POST /review` gave QUEUED, then PENDING, and an `ok` review arrived 25 s later, ahead of
      the analysis backlog; afterwards it gave EXISTS. Visibility gating: `ReviewPanel.test.tsx`.
- [x] Changing `OLLAMA_MODEL` requires no code change.
- [x] A test verifies that deliberately corrupted LLM output is rejected by validation, and
      validation matches `llm_reviews.md` (F7; `tests/test_llm_validation.py`).
- [x] The facts package holds only the user's own mistakes (fixed `dc39e31`).
- [x] The prompt version is recorded correctly under Compose: it comes only from
      `llm.REVIEW_PROMPT_VERSION` (F8; `tests/test_prompt_version.py`).
