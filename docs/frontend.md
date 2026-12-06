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
| /              | Landing       | 1; redesigned in 9: hero, demo puzzle, pillars, showcase, footer. Public, static data only (`lib/landingSamples.ts`) |
| /licenses      | Licenses      | 9. Public. Licenses (ADR 0019) and the privacy disclosure (`#privacy`) |
| /status        | Status        | 0. Failed jobs and retry since 7 (`#failed-jobs`) |
| /games         | Games         | 1; Lichess games marked and the linked account named (12c). Since 16: tabs **All games** and **To review** (`?tab=review`, own player only, `ReviewQueue`, ADR 0036) |
| /games/:id     | GameDetail    | 1–4. `?ply=N` opens the game at that move (7). Since 16: turning points (`TurningPointsList`, dots on the eval chart), **Drill this** on own moves (`DrillButton`), and **Review it yourself** (`?self=1`, `SelfReviewPanel`, then `SelfReviewReveal`): the eval chart, classifications, engine view, coach, turning points and AI review stay hidden until submit. Since 17: **Convert it** / **Save it** on an own game's decisive move |
| /train         | Train         | 3. Since 14: the tactics rating badge (links to `/progress#tactics`) and **Calculate a whole line** (to the mate-in-two theme) |
| /progress     | Progress      | 11. Recommendations with their evidence, baseline and since-practice rates per practised type (gated, "Not enough data yet"), puzzles next to games (labelled correlation), types not practised, methodology notes (ADR 0026). Always the account's own player. Since 13: **Over time** (`DiagnosisTrends`): rating and accuracy (10-game rolling mean) charts per time class, rapid first, and conversion by month. Since 14: **Tactics rating** (`TacticsRatingSection`, `#tactics`, ADR 0034): find-the-move and calculation ratings, the rating over time per motif, and each motif's rating linked to its practice |
| /training     | Training      | 10c. Tabs Openings, Themes (`?tab=themes`), Endgames (`?tab=endgames`, since 17: `EndgamesTab` with the library, positions due again, and Convert it / Save it positions from own games), Master games (`?tab=master`), with today's suggestion (ADR 0024) |
| /training/endgames/:lessonId | Endgame lesson | 17. The lesson text and each position (goal, move limit, progress, key-move hint) with **Play it out** (ADR 0037) |
| /training/endgames/play | Endgame play-out | 17. `?key=<position key>`, then `&attempt=<id>` once started so a reload resumes. Board against the engine service, goal, move counter, the engine's win% for you, end state, **Try again**, back to the lesson or the game |
| /training/courses/:courseId | Course | 10c. Steps with text, lines on a board (`LineViewer`), and practice positions; `?step=<id>`, else resumes at the first incomplete step |
| /training/themes/:themeId | Theme practice | 10c. Supplementary Lichess puzzles (CC0), labelled with source and license; not counted in weaknesses. Since 14: ordered near the motif rating once rated, the rating badge, and **Calculate the line** on puzzles of 3 plies or more |
| /weaknesses    | Weaknesses    | 5. Since 13: **Costing you the most** leads for the account's own player (`CostingYouMost`, ADR 0033): mistakes ranked by points lost per game, by type, phase or opening, each with its costliest moves and a practice link; clock profile with a time-pressure drill link; conversion and save rates |
| /reports       | Weekly reports | 13. Stored weekly snapshots (ADR 0033): list, the selected report (`?id=`, else the newest; opening it marks it seen), next week's priorities linked to a theme or focused session, the week's games, ratings, practice, conversion, and top costs with their movement; **Report on the last 7 days** saves one on demand. Sidebar `g` then `e` |
| /explorer      | Openings      | 12b. Common opening mistakes of 1000–1399 movers in the account's players' analyzed chess.com games: families and variations (gated at 10 games), common mistakes on a board (played and best move), each linked to the game at that move, "How this is made" notes (ADR 0030). Sidebar `g` then `o` |
| /repertoire   | Repertoire    | 18. Tabs (`?tab=` `tree`, `drill`, `deviations`) and colour (`?color=`). Tree: your moves bold, prepared replies muted, verdict badges, Remove (with what follows); Add a line from a course or on the board, checked by the engine before saving (conflicts refused, a mistake saved only on purpose). `?add=game\|explorer&game=<id>&ply=<n>` opens a handed-over line. Drill: due positions, your move, the result and the course plan. Deviations: costliest first, Drill this / Add to repertoire (ADR 0038). Sidebar `g` then `k` |
| /play         | Play          | 19. Practice games against the engine service (ADR 0039). Setup: level (800–2400, default from your rating), rapid time control, blunder check, start (normal, your repertoire, a course line, an endgame position; `?kind=repertoire&move=`, `?kind=endgame&key=`, `?kind=game&game=&ply=` from links; `?tc=600%2B5` chooses the time control, from the daily plan). Game (`?game=<id>`): board, server-kept clocks counting down, moves, the blunder-check question named on the opponent's side of the board, Resign; the end with **Review it yourself** and the analysis. Recent practice games and the practice clock profile. Sidebar `g` then `y` |
| /guide        | Guide         | 20. The user guide (ADR 0041): topics by group with a search; `/guide/:topicId` shows one topic, its tips, a link that opens the feature, and the previous and next topics. Static content in `src/guide/` (no API calls). Every page's header links its topic (**How this page works**). Sidebar `g` then `u` |
| /plan          | Plan          | 15. The signed-in home (ADR 0035): today's items in order with minutes, done counts and a link each; minutes-a-day picker (15/30/60); closed and reopened weaknesses until dismissed; the week and plan streak; goal form and forecast with its interval or missing sample; skill bars for the next milestone, each with a link (an empty bar says where to start). An account not yet onboarded is sent to `/welcome` (`OnboardingGate`). Sidebar `g` then `d` |
| /sessions      | Sessions      | 6a. `?focus=a,b`, `?game=<id>` or `?tag=<tag>` start a session directly (7). Since 15: today's plan progress links back to `/plan` (`PlanProgressBanner`). An account not yet onboarded is sent to `/welcome` (`OnboardingGate`, 10) |
| /welcome       | Welcome       | 10. First-login wizard (ADR 0021): fetching, first-pass analysis with estimate, the first review (9c's request flow), then the most instructive game and its puzzle. Empty states (no games, no mistakes) offer "Check again" or the games, and the landing page's static sample game. **Skip for now** or any way forward marks the account onboarded |
| /players       | Players       | 8. Your player and the players you follow: follow, scout, sync, unfollow. Each followed player can have a Lichess account (`PlayerLichessLink`, ADR 0032): syncing them imports both, and the sync line counts the Lichess games. Your own is linked in Settings |
| /settings      | Settings      | 7. Account details, password change, and sign out since 8; "Your data" download (`/api/export`, 12e); Lichess account link (`LichessLinkSection`, 12c) |
| /login         | Sign in       | 8. Public. `?next=` returns to the page that needed a session |
| /register      | Register      | 8. Public. Email, password, and your own chess.com username |

`/`, `/licenses`, `/login`, and `/register` are public (`PublicLayout`: header and footer) and make
no protected API calls (AGENTS rule 15). The landing page and `/licenses` make no API calls at all.
The header offers "Open the app" when this browser was signed in at the app's last check
(`lib/auth.ts` `rememberSignedIn`, set by `RequireAuth` and cleared on sign-out); it is only a hint,
so a stale one leads to the sign-in page. The landing page's sample data is generated from a public
fixture game by `scripts/generate_landing_samples.sh`; its demo puzzle must pass the same filters as
real puzzles. Every other route renders inside `RequireAuth` and `AppShell`: signed out, it redirects
to `/login?next=<path>`; any `401` from the API re-checks the session (`api/http.ts` fires
`UNAUTHORIZED_EVENT`).

## Accounts and players (Phase 8, ADR 0017)

- `useMe()` (`hooks/usePlayer.ts`) loads `GET /api/auth/me` under the query key `["me"]`.
  Sign-in and registration put the response there after clearing every cached query, so data
  from a previous account never shows.
- **Player switcher** (header, `PlayerSwitcher`): the player the app shows, either you or a player
  you follow. Pages read it with `usePlayer()` / `useCurrentPlayer()` and pass it as the API's
  `player` parameter. A stored choice that is no longer linked falls back to your own player.
- **`PlayerContext`** banner on Games, Train, Weaknesses, and Sessions while scouting a followed
  player: puzzles from their mistakes train you, and your progress stays on your account. It
  links back to your own games.
- **Players page:** "Follow & import" starts a sync (`POST /api/sync` follows the player), and
  each row offers Scout (weaknesses), Games, Train, sync, and Unfollow (with a confirmation).

## App shell (Phase 7)

- **Sidebar** (desktop, `md` and up): the sections from `src/lib/navigation.ts` in order
  Sessions, Games, Train, Weaknesses, Players, Status, Settings. The active route is highlighted
  (`aria-current="page"`). Sessions shows a badge with the due-review count from
  `/api/sessions/today` (`10+` when a full session is due). It collapses to icons; the choice is
  remembered.
- **Drawer** (mobile): the same list in a native `<dialog>` opened as a modal, so focus is
  trapped, Esc closes it, and the page behind is inert. Any navigation closes it. The project has
  no Radix packages installed, and the native element gives the same keyboard and ARIA behavior
  without a new dependency.
- **Keyboard shortcuts:** `g` then `d`, `s`, `g`, `t`, `l`, `r`, `w`, `e`, `o`, `p`, `h` or `,` (Plan, Sessions,
  Games, Train, Training, Progress, Weaknesses, Reports, Openings, Players, Status, Settings; `NAV_ITEMS` in
  `lib/navigation.ts`). `?` lists them. Ignored while typing or with a modifier key.
- **Move keys** (`useMoveNavigation`, every game view): ← / → previous and next move, ↑ / ↓ first
  and last. Window-wide in the game view; on the landing page only while the sample replay has
  focus, so ↑ / ↓ keep scrolling the page. Ignored while typing, with a modifier, or while a modal
  is open.
- **Logo and home:** inside the app the logo goes to `/plan` (ADR 0035). `/`, `/login`, and `/register`
  send a browser with the sign-in hint to the app (`RedirectIfSignedIn`), without calling the
  API; `RequireAuth` clears a stale hint, so an expired session ends on the sign-in form.
- **Activity pill** (header): the sync this tab started and the player's review requests
  ("Writing review", "2 reviews queued"). Engine analysis counts and failed jobs are on the Status
  page and the Games page's job progress (ADR 0020). It follows the sync (`src/lib/activeSync.ts`, set by
  the Games page) from any page. It links to `/status`.
- **Review bell** (header): finished review requests the player has not opened yet (ADR 0020).
- **Breadcrumbs** on nested views: Games › vs opponent › Move 24.

## Navigation bridges (AGENTS rule 12)

| From | Link | To |
|---|---|---|
| Game | Train this game's mistakes | `/sessions?game=<id>` |
| Review (habit to fix) | Practise it on this game's mistakes | `/sessions?game=<id>` |
| Weakness card | Start focused session | `/sessions?focus=<type>` |
| Puzzle (after the answer) | View original game at move N | `/games/<id>?ply=<ply>` |
| Session summary | Start next session, See your weaknesses | `/sessions`, `/weaknesses` |
| Plan (item) | Start / Do more; empty skill bar's start link; Sync your games (forecast without enough games) | the item's `link`, the skill's `link`, `/games` |
| Sessions (plan banner) | Open your plan | `/plan` |
| Failed job | Open game | `/games/<id>` |
| Settings | Sync another account, today's session | `/games`, `/sessions` |
| Welcome (ready) | See the mistake, Solve your first puzzle | `/games/<id>?ply=<ply>`, `/sessions?game=<id>` |
| Welcome (no mistakes) | Browse your games | `/games` |
| Game (start position) | Go to your first mistake; Previous / Next mistake | the mistake's ply |
| Game move, puzzle (after the attempt) | Ask the coach (`CoachPanel`) | the conversation in place |
| Sessions (today card, empty queue) | Continue the course / Practise the learn-next theme; Training | `/training/courses/<id>?step=<step>`, `/training/themes/<id>`, `/training` |
| Course step (last position solved) | Next step; course complete → practise a theme | `?step=<next>`, `/training?tab=themes` |
| Theme practice | Train your own (when the player has mistakes of the kind); Learn next when all solved | `/train?theme=<type>`, `/training/themes/<id>` |
| Progress (recommendation) | Start a focused session, Practise the theme, Open the course, Replay with the coach, Open the first one; each evidence game | `/sessions?focus=<type>`, `/training/themes/<id>`, `/training/courses/<id>`, `/games/<id>`, `/games/<id>?ply=<ply>` |
| Progress (empty) | Go to your games; Start today's session | `/games`, `/sessions` |
| Weaknesses, Sessions (priority note) | See your progress | `/progress` |
| Master game | More master games (breadcrumbs Training › Master games) | `/training?tab=master` |
| Game (own lost or drawn game with a decisive own move) | Convert it / Save it | `/training/endgames/play?key=game:<id>:<ply>` |
| Endgames tab | Play it out; See the game / The game; lesson Start, Continue, Review; empty own positions → Sync and analyze your games | `/training/endgames/play?key=…`, `/games/<id>?ply=<ply>`, `/training/endgames/<lesson>`, `/games` |
| Endgame play-out (ended) | Try again; Back to the lesson; Back to the game; More endgames | a new attempt, `/training/endgames/<lesson>`, `/games/<id>?ply=<ply>`, `/training?tab=endgames` |
| Game (own, analyzed; viewing an opening move, ply ≤ 24) | Add to repertoire | `/repertoire?color=<c>&add=game&game=<id>&ply=<ply>` |
| Explorer common mistake | Add the better move to your repertoire | `/repertoire?color=<c>&add=explorer&game=<id>&ply=<ply>` |
| Course page | Keep this course's lines in your repertoire | `/repertoire?tab=tree` |
| Repertoire tree / saved line | Drill them; due count | `/repertoire?tab=drill` |
| Repertoire drill | The course plan; Your deviations; empty repertoire → Add a line | `/training/courses/<id>`, `/repertoire?tab=deviations`, `/repertoire?tab=tree` |
| Repertoire deviations | Drill this; Add to repertoire; See the game; no games → Sync and analyze your games | `/repertoire?tab=drill`, `/games/<id>?ply=<ply>`, `/games` |
| Plan (openings, positions due) | Drill your repertoire | `/repertoire?tab=drill` |
| Plan (practice game, 60-minute days) | Play a practice game (10+5) | `/play?tc=600%2B5` |
| Every signed-in page (header) | How this page works | `/guide/<topic>` |
| Guide topic | Open <feature> | the feature it explains |
| Play (game over) | Review it yourself; See the analysis; New game | `/games/<id>?self=1`, `/games/<id>` |
| Play (recent games) | Review it yourself; Analysis | `/games/<id>?self=1`, `/games/<id>` |
| Repertoire tree (your move) | Play from here | `/play?kind=repertoire&move=<id>` |
| Endgame lesson position | Play a timed game from here | `/play?kind=endgame&key=<key>` |
| Game (own, analyzed, a move follows) | Play on from here | `/play?kind=game&game=<id>&ply=<ply>` |
| Game (practice) | Practice game label | `/play` |
| Progress (conversion by month), Plan (endgame item), Skills (*Won positions converted*) | Play them out | `/training?tab=endgames` |

## Client state (browser storage)

Server data stays in TanStack Query. These are client-only values, shared through
`src/lib/clientStore.ts` (a `useSyncExternalStore` wrapper that re-renders every subscriber when a
value changes):

| Value | Module | Storage key |
|---|---|---|
| Player being viewed (header switcher; validated against `/api/auth/me`) | `hooks/usePlayer.ts` | `tempo-username` |
| Board theme and pieces | `lib/theme.ts`, `hooks/useTheme.ts` | `tempo-theme` |
| Dark mode | `lib/preferences.ts` | `tempo-dark-mode` |
| Coordinates (default on), sound (default off) | `lib/preferences.ts` | `chess-trainer-preferences` |
| Sidebar collapsed | `components/AppShell.tsx` | `chess-trainer-sidebar-collapsed` |
| Sync started in this tab | `lib/activeSync.ts` | `chess-trainer-active-sync` (sessionStorage) |
| Analysis guide dismissed | `pages/GameDetailPage.tsx` | `chess-trainer-analysis-guide-seen` |

Keys from before the rename keep their `tempo-` prefix so saved settings survive (`lib/brand.ts`).

**Sound** (`lib/sound.ts`): short tones for a move, a correct or wrong answer, and a drill timing
out, synthesized with the Web Audio API. No audio files and no dependency. They play only when
the setting is on.

## Key Components

The game board and move list are implemented inside `GameDetailPage`. The selected move is shown
next to the engine's view (`MoveInsight`): the classification, the mover's winning chances before
and after, and the engine's best move and line in SAN (`pvUci` converted with chess.js,
`lib/lines.ts`). **Show best move** puts the position before the move on the board with the best
move as an arrow; **Find a better move** (any move where the engine's move was not played) lets
the player drag a move on that position and says whether it is the engine's choice. Stepping to another move ends both.
**Previous / Next mistake** jump between the player's mistakes. The `CoachPanel` follows the
selected move. `AnalysisGuide` explains the view on the first visit to an analyzed game; the `?`
in the game header shows it again (Phase 10b).

The puzzle board is the `PuzzleBoard` component, shared by `/train` and practice sessions.

| Component      | Purpose                                                     |
|----------------|-------------------------------------------------------------|
| `PageShell`    | Common page layout                                          |
| `ui/Button`, `ui/buttonVariants` | The one button hierarchy (S7): `primary` (at most one per view), `secondary`, `ghost`, `destructive`; sizes `sm`, `md`, `lg`, `icon`. Links styled as buttons use `buttonVariants(...)` |
| `ui/ConfirmDialog` | Confirmation modal for destructive or significant actions, on the native `<dialog>` (`hooks/useModal`). Focus starts on Cancel. Never use `window.confirm` or `window.alert` |
| `RedirectIfSignedIn` | Sends a signed-in browser from `/`, `/login`, `/register` to the app (tested in `RedirectIfSignedIn.test.tsx`) |
| `EvalChart`    | Win probability per ply (Recharts), flipped to White's view for display (ADR 0004) |
| `ReviewPanel`  | LLM review, model/prompt tag, regenerate (asks first in a `ConfirmDialog`; the earlier review is kept). Nothing is requested on load: **Get an AI review** asks, then the panel shows the request's queue position and estimate, writing, failed (Try again), or the review, and marks a finished request seen (ADR 0020; tested in `ReviewPanel.test.tsx`). On the game page it sits full width below the board: the summary, then key moments in a grid of cards (each with **Show on board**, which moves the board to that ply and scrolls it into view), then strengths beside the habit to fix |
| `ReviewBell`   | Header notifications ("Notifications"): badge of finished, unseen review requests and unseen weekly reports (ADR 0033, polled every 5 minutes, `POLLING.WEEKLY_REPORTS`); the menu links each report to `/reports?id=` and each request to its game (marking it seen), shows running ones, and can dismiss (tested in `ReviewBell.test.tsx`) |
| `JobProgress`  | Polls `/api/jobs/summary` while jobs are pending or running (Games page) |
| `AppShell`     | Sidebar, mobile drawer, shortcuts, header (tested in `AppShell.test.tsx`). The sections scroll; Guide, Status and Settings (`pinned` in `lib/navigation.ts`) stay at the bottom. The header's help link reads **Help** on narrow screens |
| `ActivityPill` | Header indicator for the player's own work: a sync and their review requests. No engine counts or failed badge (ADR 0020; tested in `ActivityPill.test.tsx`) |
| `FailedJobs`   | Status page list of failed jobs with `last_error` and Retry (tested in `FailedJobs.test.tsx`) |
| `Breadcrumbs`  | Trail for nested views (tested in `Breadcrumbs.test.tsx`) |
| `RequireAuth`  | Gate for signed-in routes (tested in `RequireAuth.test.tsx`) |
| `PlayerSwitcher` | Header menu: your player and followed players, plus "Follow a player" |
| `PlayerContext` | Banner while scouting a followed player |
| `Switch`       | On/off setting (`role="switch"`) |
| `Pagination`   | Paged lists (tested in `Pagination.test.tsx`)               |
| `CoachPanel`   | The AI coach for one move or puzzle (ADR 0022): the conversation, suggested questions, a box to ask (Enter sends, 500 characters), the question's status and estimate while it is answered, Ask again after a failure, and a notice on a flagged answer. One open question at a time. Used by the game view and `PuzzleBoard` (tested in `CoachPanel.test.tsx`) |
| `MoveInsight`, `AnalysisGuide` | The game view's engine comparison and first-visit guide (tested in `GameDetailPage.test.tsx`) |
| `PuzzleBoard`  | One puzzle on the Train board: click or drag, hint, result, optional retry. The server judges each attempt and returns the solution (shown in SAN); the hint asks `/hint` for the square only, so the answer never reaches the browser first (ADR 0023). After the attempt, the `CoachPanel` opens for the puzzle. Records each attempt. Without retries (sessions, so the schedule sees one attempt), a failed puzzle offers **Practice it again**: judged on the board against the solution it already has, and not recorded. Keyed by puzzle id. With `timeLimitMs` (timed drills) it shows a countdown; running out records a failure with `timeMs` = the limit, and the limit goes to the API, which enforces it. Since 14 (ADR 0034): untimed puzzles of 3 plies or more offer **Find the move** / **Calculate the line**; in line mode the pieces stay put, the player enters the whole line (Undo, Submit line), and the result shows their line with the differing move marked beside the engine line. A rated attempt shows the rating change (tested in `PuzzleBoard.test.tsx`) |
| `SessionRunner` | Runs a snapshot of `/api/sessions/today` one puzzle at a time with n of N progress. Records the session once on finish or exit, then shows a summary with bridges (tested in `SessionRunner.test.tsx`). Also runs timed drills (`timeLimitMs`, `label`); the drill constants live in `src/lib/drills.ts` |
| `ThemeSelector`, `chess-pieces` | Board themes and piece sets                |
| `Board`        | Every chessboard (ADR 0042): theme, a named group, pieces named by colour and square, **Position in words**, moves announced, no animation under reduced motion, and **Type your move** (`MoveInput`, SAN or UCI) when given `onTypedMove`. `decorative` for thumbnails whose card names the position. Never render `react-chessboard` directly (tested in `Board.test.tsx`) |
| `MoveBoard`    | A `Board` that takes one legal move by drag, click or typing; the parent owns the position (practice games, repertoire) |
| `ChartData`    | A chart's text alternative: the chart is an image named by a summary, with **Show as a table** (tested in `ChartData.test.tsx`) |
| `SkipLink`     | **Skip to main content**, first on every page; focuses `<main id="main">` |

## API Communication

All HTTP calls go through typed client files in `src/api/`, one file per API resource
(e.g. `src/api/games.ts`, `src/api/puzzles.ts`). These files export functions that TanStack
Query hooks call. No `fetch` calls outside of `src/api/`.

`src/api/http.ts` is the only place that calls `fetch`. It sends the session cookie
(`credentials: "same-origin"`), adds `X-XSRF-TOKEN` from the `XSRF-TOKEN` cookie on mutating
requests (fetching `/api/auth/csrf` first when the cookie is missing), and throws `HttpError` with
the status and the API's error message (tested in `http.test.ts`).

All response types are defined in `src/types/` and mirror the Spring DTOs. If a DTO changes,
the TypeScript type must be updated.

## Polling

All intervals live in `src/lib/polling.ts` (AGENTS rule 13):
- `JOB_SUMMARY`, 3 s: job progress on the Games page while anything is pending or running.
- `REVIEW_REQUESTS`, 4 s, and `REVIEW_REQUESTS_HIDDEN`, 30 s: the review-request list
  (`useReviewRequests`, shared by the header and the review panel) while a request is queued or
  being written, including in a hidden tab, so the notification still arrives (ADR 0020). With
  nothing open it does not poll.
- `SYNC_PROGRESS`, 2 s: a running sync.
- `STATUS_PAGE`, 10 s: the Status page.
- `DUE_REVIEWS`, 60 s: the due-review badge in the sidebar.
- `ONBOARDING`, 2 s: the welcome wizard while games are fetched or analyzed, or until the first
  puzzle exists (ADR 0021).
- `COACH`, 2 s, and `COACH_HIDDEN`, 15 s: a coach conversation while its last question waits for
  the answer (`useCoachThread`, ADR 0022). Otherwise it does not poll.

## Dev Proxy

Vite proxies `/api` to `http://api:8084` in development. This means the React dev server and
the Spring API are on the same origin from the browser's perspective, avoiding CORS in dev. In
production mode nginx serves the build and proxies `/api/` the same way (ADR 0031).

The target comes from `VITE_API_PROXY_TARGET` (`http://api:8084` in Compose) and falls back to
`http://localhost:8084`. See `vite_proxy.md`.

## Conventions

- All imports use the `@/` alias (resolves to `src/`).
- Component files use PascalCase, and hook files use camelCase prefixed with `use`.
- Tests sit next to the code as `*.test.ts(x)`. The shared setup is in `src/test/setup.ts`.
- Brand strings (the product name is **Chess Trainer**) live in `src/lib/brand.ts`.
- No inline styles. Tailwind utilities only.
- Accessible by default. No shadcn/Radix components are installed yet. Interactive controls use
  native elements with the right roles (`<dialog>` for the drawer and dialogs, `role="switch"`
  for settings toggles). Buttons and confirmations use the shared `ui/` components; the variants
  are built with `class-variance-authority`, already a dependency.
- WCAG 2.2 AA (ADR 0042, AGENTS.md rule 17): each route's title is in `lib/pageTitles.ts`
  (`useSubjectTitle` adds a game or topic); boards go through `Board`; charts through
  `ChartData`; status uses `aria-live="polite"`; reduced motion is a global rule in `index.css`,
  and the theme's contrast is tested from its tokens (`lib/contrast.test.ts`).
- Text: `text-xs` is 13px and `text-sm` 15px (`@theme` in `index.css`); nothing under 12px
  (`lib/textSizes.test.ts`). Settings → **Text size** sets `data-text-size` on `<html>`
  (`TextSizeSync`), scaling the root font size to 112.5% or 125%.
- Hints mark only the square of the piece to move, never the destination (S7).
