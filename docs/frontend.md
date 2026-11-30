# Frontend

## Stack

Exact versions are in `web/package.json` and `pnpm-lock.yaml`.

| Library            | Version | Role                                             |
|--------------------|---------|--------------------------------------------------|
| React              | 19      | UI framework                                     |
| TypeScript         | 5.9     | Type safety (`pnpm typecheck` = `tsc -b`)        |
| Vite               | 7       | Build tool and dev server                        |
| Tailwind CSS       | 4       | Utility-first styling                            |
| shadcn/ui (Radix)  | current | Accessible component primitives (new-york style) |
| React Router       | 7       | Client-side routing (`react-router-dom`)         |
| TanStack Query     | 5       | Server state, polling, caching                   |
| react-chessboard   | 5       | Interactive board                                |
| chess.js           | 1       | Move validation, PGN parsing, board state        |
| Recharts           | 3       | Eval chart, trend charts                         |
| Redux Toolkit      | 2       | Client-only UI state. The store is configured but empty and is not yet provided to the tree |
| Vitest + Testing Library + jsdom | 5 / 16 / 31 | Unit and component tests (`pnpm test`) |

## State Management Split

- **Server state** (games, puzzles, jobs, stats): TanStack Query exclusively. No Redux for
  server data. This gives automatic caching, background refetching, and polling with a single
  hook.
- **Client state** (board position during replay, current puzzle state, UI mode): Redux
  Toolkit. Kept minimal; most state lives in TanStack Query.

## Routes

| Path           | Page          | Phase |
|----------------|---------------|-------|
| /              | Landing       | 1 (public landing redesign in Phase 9) |
| /status        | Status        | 0     |
| /games         | Games         | 1     |
| /games/:id     | GameDetail    | 1–4   |
| /train         | Train         | 3     |
| /weaknesses    | Weaknesses    | 5     |
| /sessions      | Sessions      | 6a    |
| /settings      | Settings      | 7 (planned) |

## Key Components

The game board and move list are implemented inside `GameDetailPage`. The puzzle board is the
`PuzzleBoard` component, shared by `/train` and practice sessions.

| Component      | Purpose                                                     |
|----------------|-------------------------------------------------------------|
| `PageShell`    | Common page layout                                          |
| `EvalChart`    | Win probability per ply (Recharts), flipped to White's view for display (ADR 0004) |
| `ReviewPanel`  | LLM review, model/prompt tag, regenerate. Requests the review on demand (`POST /review`) once, only while the page is visible (`usePageVisible`, ADR 0014); tested in `ReviewPanel.test.tsx` |
| `JobProgress`  | Polls `/api/jobs/summary` while jobs are pending or running |
| `Pagination`   | Paged lists (tested in `Pagination.test.tsx`)               |
| `PuzzleBoard`  | One puzzle on the Train board: click or drag, hint, result, optional retry. Records each attempt. Keyed by puzzle id. With `timeLimitMs` (timed drills) it shows a countdown; running out records a failure with `timeMs` = the limit, and the limit goes to the API, which enforces it (tested in `PuzzleBoard.test.tsx`) |
| `SessionRunner` | Runs a snapshot of `/api/sessions/today` one puzzle at a time with n of N progress. Records the session once on finish or exit, then shows a summary with bridges (tested in `SessionRunner.test.tsx`). Also runs timed drills (`timeLimitMs`, `label`); the drill constants live in `src/lib/drills.ts` |
| `ThemeSelector`, `chess-pieces` | Board themes and piece sets                |

## API Communication

All HTTP calls go through typed client files in `src/api/`, one file per API resource
(e.g. `src/api/games.ts`, `src/api/puzzles.ts`). These files export functions that TanStack
Query hooks call. No `fetch` calls outside of `src/api/`.

All response types are defined in `src/types/` and mirror the Spring DTOs. If a DTO changes,
the TypeScript type must be updated.

## Polling

All intervals live in `src/lib/polling.ts` (AGENTS rule 13):
- `JOB_SUMMARY`, 3 s: job progress while anything is pending or running, and a review that is
  still being generated (not while the tab is hidden).
- `SYNC_PROGRESS`, 2 s: a running sync.
- `STATUS_PAGE`, 10 s: the Status page.

## Dev Proxy

Vite proxies `/api` to `http://api:8084` in development. This means the React dev server and
the Spring API are on the same origin from the browser's perspective, avoiding CORS in dev.

The target comes from `VITE_API_PROXY_TARGET` (`http://api:8084` in Compose) and falls back to
`http://localhost:8084`. See `vite_proxy.md`.

## Conventions

- All imports use the `@/` alias (resolves to `src/`).
- Component files use PascalCase, and hook files use camelCase prefixed with `use`.
- Tests sit next to the code as `*.test.ts(x)`. The shared setup is in `src/test/setup.ts`.
- Brand strings (the product name is **Chess Trainer**) live in `src/lib/brand.ts`.
- No inline styles. Tailwind utilities only.
- Accessible by default: shadcn components are built on Radix UI primitives which handle
  keyboard navigation and ARIA automatically.
