# Agent Working Agreement

Rules for AI agents (and humans) working on this codebase. The numbered rules in §2 are binding.
The other sections explain how to apply them. If a rule conflicts with a task, stop and ask; do
not pick a side silently.

---

## 0. Before you start any task

Read in this order, and stop as soon as you have enough context:

1. `AGENTS.md` (this file).
2. `docs/architecture_overview.md`: services, boundaries, key decisions.
3. `docs/plan.md`: product scope, data model summary, BOM, conventions.
4. The **current phase file** in `docs/plan/`. Status lives in `docs/plan.md` §8. While any
   stabilization workstream in `docs/project_review.md` §4 is open, that workstream is the current
   work. Otherwise the current phase is the first one in `plan.md` §8 that is not "Done". If the
   user names a phase or workstream, that takes precedence.
5. The topic doc for the area you are touching (`data_model.md`, `api_design.md`, `worker.md`,
   `frontend.md`, `chess_analysis.md`, `llm_reviews.md`, `job_queue.md`, `testing_strategy.md`).
6. Relevant ADRs in `docs/adr/`.

Then state, briefly, before writing code:
- which phase or workstream the task belongs to,
- which files and layers it touches (db / worker / api / web / docs),
- which acceptance checks it moves forward.

**Source-of-truth order when things disagree:** applied Flyway migrations and running code
describe *what is*. ADRs, then `plan.md`, then the phase file, then topic docs describe *what
should be*. If code and docs disagree, do not "fix" either side on your own. Report the drift.
Then either fix the doc in the same change (if the code is clearly correct) or ask.

---

## 1. Repository map

| Path | What lives there | Owner rules |
|---|---|---|
| `api/` | Spring Boot (Kotlin, JDK 25), package `me.apella.chesstrainer` | §3.1 |
| `api/src/main/resources/db/migration/` | Flyway migrations: the **only** place DDL runs | Rules 3, 11 |
| `worker/src/worker/` | Python 3.12 worker: Stockfish, puzzles, Ollama reviews | §3.2 |
| `worker/src/worker/db.py` | **All** worker SQL | Rule 4 |
| `web/` | React 19 + Vite + Tailwind + shadcn, TanStack Query | §3.3 |
| `fixtures/` | PGNs and expected outputs for tests | Rule 6 |
| `docs/` | Plan, phase files, topic docs, ADRs | §4 |

`web/` is part of this repository (ADR 0005). Do not reintroduce submodules or nested git
repositories. One commit may change the API, the worker, and the web app together.

---

## 2. Binding rules

1. **One phase at a time.** Work only on the current phase or the named workstream. Do not build
   ahead, even when it looks cheap. If you notice out-of-scope work, record it under
   "Follow-ups" in your report instead of doing it.

2. **Respect architectural decisions.** The decisions in `docs/architecture_overview.md` and
   `docs/adr/` are intentional. If a task seems to require breaking one, stop and write a new
   ADR in `docs/adr/` (next free number, using the template in §4) instead of working around it.

3. **Flyway owns the schema.** Only Flyway migrations in `api/src/main/resources/db/migration/`
   change the schema.
   - Never edit, rename, or delete an applied migration. Always add a new one.
   - Name new migrations `V{next}__snake_case_description.sql` and start each file with a
     comment saying what it creates or changes and why.
   - Every migration must be compatible with Hibernate `ddl-auto: validate`. Update the matching
     JPA entity in the same change.
   - Update `docs/data_model.md` in the same change.

4. **Worker SQL lives in `db.py` only.** All SQL in the worker belongs in
   `worker/src/worker/db.py`. Other modules call functions from `db.py`, and those functions are
   what tests mock. Never run DDL from the worker.

5. **The LLM never computes chess facts.** Evaluations, best moves, mistake types, and phases come
   from the engine pipeline. The LLM only turns them into prose.
   - Every LLM output goes through validation in `llm.py` before it is stored.
   - If validation fails, the review is stored with `validation_status = 'flagged'` and the
     pipeline continues. Never store unvalidated output as `ok`.
   - Do not weaken validation to make output pass.

6. **Tests with every change.** Use fixtures in `fixtures/` (or `api/src/test/resources/fixtures/`),
   not the live chess.com API.
   - No live network calls in tests: no chess.com, no Ollama, no internet.
   - Tests that need Stockfish are marked `@pytest.mark.engine`. Tests that need Postgres are
     marked `@pytest.mark.db` (worker) or extend `IntegrationTestBase` (API, Testcontainers).
   - A bug fix comes with a test that fails without the fix.

7. **Verify before declaring done.** Before reporting a phase or workstream complete:
   - A cold `docker compose up --build` works from a clean checkout.
   - `make test` and `make lint` pass.
   - Every acceptance check for the phase is satisfied. List each check with how it was verified.
   - The README documents how to demo it, and the phase status in `docs/plan.md` §8 is updated.
   - Report what you could **not** verify, and why (for example, "Stockfish not installed on host;
     engine tests skipped"). Never report a check as passing if you did not run it.

8. **When something says verify** (library versions, Ollama request fields, Stockfish packaging,
   chess.com API behaviour): check current official documentation, and note what you found and
   the source in the change (commit body, ADR, or doc).

9. **Ask before adding anything new.** Do not add any dependency, service, table, endpoint, env
   var, or job kind that is not listed in `docs/` without writing an ADR first and getting
   approval. Version bumps of existing dependencies are allowed but must be called out in the
   report.

10. **Commit conventions.** Use Angular Conventional Commits for all commits:
    ```
    <type>(<scope>): <short summary>

    [optional body: why, not what; note anything verified per rule 8]
    ```
    Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`
    Scopes: `api`, `worker`, `web`, `db`, `infra`, `docs`

    - **Isolate commits to logical units.** Each commit should be a cohesive set of related
      changes across the affected files. Avoid bundle commits that mix unrelated concerns or
      phases.
    - Migrations get their own `feat(db): ...` commit (or share one with their entity change).
    - Summary in the imperative mood, lowercase, no trailing period, at most about 72 characters.
    - Never commit `.env`, secrets, `backups/`, build outputs, or `node_modules/`.
    - Do not push, force-push, rebase pushed history, or delete branches without explicit
      approval.

    Examples:
    - `feat(api): add /api/status endpoint`
    - `feat(db): add V1 Flyway migration for users and heartbeats`
    - `chore(infra): configure docker-compose with all four services`

11. **Preserve active user data.** The PostgreSQL database contains active personal training data
    that must NEVER be destroyed.
    - NEVER run `docker compose down -v`, `make clean`, `docker volume rm`, or `docker system prune
      --volumes`.
    - NEVER drop tables or columns, truncate tables, or run `DELETE`/`UPDATE` without a `WHERE`
      clause against the live database.
    - All schema evolution must be additive and backwards-compatible with existing rows. New
      columns need a default or must be nullable. Type changes need an explicit, lossless `USING`
      cast.
    - Take a backup (`make backup`) before applying any new migration to the live database. Say in
      your report that you did.
    - Tests never touch the live database. They use Testcontainers or a dedicated test database.
    - Re-deriving data (re-analysis, reclassification, review regeneration) must create new
      versioned rows, or record the version that produced them. It must not silently overwrite
      history.

12. **Contextual UI navigation bridges.** Every feature view must offer a direct link to the next
    step in the coaching loop (for example, Game Review → Train Weakness, Weakness Card → Start
    Session, Puzzle → View Original Game). Never leave dead ends. Empty states must explain what
    to do next and link to it.

13. **Server state belongs in TanStack Query.** All API communication happens only through typed
    clients in `web/src/api/`, wrapped in TanStack Query hooks.
    - No `fetch` outside `src/api/`.
    - Do not store server data in Redux or local component state.
    - Response types live in `src/types/` and mirror the Spring DTOs.
    - Polling intervals live only in `src/lib/polling.ts`.

14. **Every phase must be standalone.** Deliverables must be fully usable end to end at the end of
    the phase. Never commit placeholder buttons, `// future flow` stubs, or links that depend on
    unbuilt phases unless the user sees clear empty-state guidance.

15. **Production and public accessibility.** Public or unauthenticated pages (such as the landing
    page and demo widgets) must load without database errors and must not call or reveal
    protected endpoints. Demo widgets use static fixture data. Until authentication ships, do not
    expose the API publicly.

16. **The user guide changes with the feature.** The in-app guide (`web/src/guide/`, ADR 0041) is
    how users learn the app. A change that adds or changes anything a user sees or does updates
    the guide in the same change. That covers a page, route, button, workflow, setting,
    threshold a user meets, or a renamed label.
    - **A new route** needs a topic that lists it in `routes`. `guide.test.ts` fails otherwise.
    - **Write for the user,** not the developer: what it is for, how to use it step by step,
      what the results mean, and **Tips** for getting the most out of it. End each topic with a
      link that opens the feature. Use the labels exactly as the UI shows them.
    - **Removed or renamed features** are removed or renamed in the guide. Never leave
      instructions for something that no longer exists.
    - **Keep implementation out of the guide.** Table names, env vars, model versions and
      thresholds belong in `docs/`. Mention a number only when users see it in the app.
    - **The phase file** has a **User guide** section listing the topics added or changed, and
      the report (§6) says what changed in the guide.

17. **Accessibility is part of done (WCAG 2.2 AA, ADR 0042).** Every UI change keeps the app
    usable with a keyboard, a screen reader, 200% zoom and reduced motion.
    - **Tests.** axe-core checks whatever every test leaves rendered (`src/test/setup.ts`), so
      a new page or component must pass it. Call `expectAccessible(container)` for a state the
      test moves past (an open dialog), and `skipA11yCheck(reason)` only with a reason. A new
      route gets a title in `lib/pageTitles.ts`.
    - **Colours** come from the theme tokens, which the contrast test checks. A new token pair
      used for text needs 4.5:1 and is added to the test. Tailwind palette text (`text-red-700`)
      needs a `dark:` variant and the shades `lib/textColors.test.ts` allows.
    - **Boards.** A new board you can move on uses `MoveBoard` or `PuzzleBoard`, so it gets
      **Type your move** and **Position in words**. Do not add a raw `<Chessboard>` with
      `onPieceDrop` and nothing else.
    - **Follow the checklist** in §3.3 and report anything you could not verify (for example,
      testing with a real screen reader).

---

## 3. Per-service conventions

### 3.1 API (Kotlin / Spring Boot)
- **Package by feature**, not by layer. Each package under `me.apella.chesstrainer` holds its own
  controller, service, repository, entity, and DTOs.
- Controllers are thin: they bind and validate parameters and call a service. Business logic and
  `@Transactional` live in services.
- Return DTOs, never entities. Errors go through `common/ErrorHandler.kt` so the error body stays
  consistent. Paged responses use `common/PagedResponse.kt`.
- **Contract changes are atomic.** If a DTO or endpoint changes, update the matching
  `web/src/types/*` and `web/src/api/*`, `docs/api_design.md`, and the tests in the same change.
- Lint: ktlint (`./gradlew ktlintCheck`).

### 3.2 Worker (Python)
- Configuration comes only from `config.py` (pydantic settings from env vars). No hardcoded
  values elsewhere. A new env var goes in `config.py`, `docker-compose.yml`, `.env.example`, and
  `docs/worker.md`, all with the **same default**.
- Every job handler must be **idempotent and safe to retry**. Check for existing work before
  writing, and never create duplicate rows.
- The claim loop never crashes. A handler raises, and the loop records `last_error` and retries
  with backoff.
- Thresholds (win percentage, puzzle filters, mistake heuristics) live as named constants in their
  module (`winprob.py`, `puzzles.py`, `classify.py`). Tests reference those constants.
- Changing analysis, classification, or prompt logic means bumping the matching version
  (engine settings on `analysis_runs`, `llm.REVIEW_PROMPT_VERSION`, `classify.CLASSIFIER_VERSION`) and noting it
  in the commit body.
- Evaluations are always stored from the **mover's perspective** (ADR 0004). Name variables
  accordingly.
- Lint: ruff. Tests: pytest.

### 3.3 Web (React / TypeScript)
- `@/` import alias. PascalCase component files, `useX` hook files.
- Tailwind utilities only (no inline styles). Use shadcn/Radix primitives for interactive
  controls so keyboard and ARIA support come built in.
- Brand strings live in `src/lib/brand.ts`.
- Every page handles loading, error, and empty states (rule 12).
- **Accessibility checklist (rule 17):**
  - every control has a visible label or an `aria-label`, and icon-only buttons have both a
    name and a `title`;
  - focus is visible, and the order follows the page;
  - dialogs trap focus and close on Escape (`useModal`);
  - status changes use `role="status"` or `aria-live="polite"`, and errors use `role="alert"`;
  - nothing depends on colour alone (add text or an icon);
  - targets are at least 24×24 px;
  - no text under 12px: `text-xs` (13px) is the smallest step, and sizes are in rem so
    **Text size** in Settings scales them;
  - drag always has a click alternative;
  - animations use Tailwind's `motion-safe:` or respect the global reduced-motion rule;
  - charts and boards have a text alternative.
- Lint: eslint, plus `tsc -b` type check.

---

## 4. Documentation rules

- **Docs change with the code.** A change that adds or changes a table, endpoint, env var, job
  kind, route, or make target updates the doc that owns that fact in the same change. Each fact
  has one owning doc:

  | Fact | Owning doc |
  |---|---|
  | Scope, decisions, BOM | `docs/plan.md` |
  | Phase deliverables and acceptance | `docs/plan/phase-*.md` |
  | Tables and columns | `docs/data_model.md` |
  | Endpoints, params, response shapes | `docs/api_design.md` |
  | Env vars | `.env.example` (+ `docs/worker.md` for worker vars) |
  | Make targets, setup | `README.md`, `docs/local_development.md` |
  | Phase status | `docs/plan.md` §8 |
  | Demo steps | `README.md` |
  | How to use a feature (for users) | `web/src/guide/` (ADR 0041) |

- Other docs link to the owning doc instead of copying its content.
- **ADR template** (`docs/adr/NNNN_short_title.md`, next free number):
  ```markdown
  # ADR NNNN: Title
  ## Status
  Proposed | Accepted | Superseded by NNNN
  ## Context
  ## Decision
  ## Rationale
  ## Consequences
  ```
- Phase files follow the template in `docs/project_review.md` §6: Goal, Depends on, Status,
  Deliverables, Out of scope, Contract changes, Tests, User guide, Demo, Acceptance checks.

---

## 5. Working style

- **Small, verifiable steps.** Prefer a series of commits that each leave the app runnable over
  one large change.
- **No drive-by refactors.** Don't reformat, rename, or restructure code unrelated to the task.
  Record it as a follow-up instead.
- **Ask when blocked on a real decision.** Examples: scope, a new dependency, breaking an ADR,
  anything touching live data. For conventional choices, pick the established pattern in the
  codebase and say so.
- **Parallel agents.** Work only in your own branch or worktree. Never modify, reset, or delete
  another agent's worktree or branch.
- **Commands that are safe without asking:** reading files, `make test`, `make lint`,
  `make backup`, `docker compose up --build`, `docker compose logs`, `docker compose restart <svc>`, and
  read-only `psql` queries.
  **Commands that always need approval:** anything in rule 11, `git push`, history rewrites,
  installing system packages, and adding hosted CI or any other external service (verification is
  local only).

## 6. Reporting

End every task with:
1. **What changed.** Files and commits, and the guide topics added or changed (rule 16).
2. **How it was verified.** Commands run and their actual results.
3. **Not verified.** What could not be checked, and why.
4. **Drift found.** Any doc or code mismatches you noticed, including guide topics that no
   longer match the app.
5. **Follow-ups.** Out-of-scope issues you noticed but did not fix.
