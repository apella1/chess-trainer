# Chess Trainer

A personal chess improvement tool that turns your chess.com games into targeted training
material. Analyzes your mistakes with Stockfish, generates puzzles from your own games,
and writes coaching reviews with a local LLM.

## Quick Start

```bash
# 1. Install prerequisites
#    - Docker Desktop (with Compose v2)
#    - Ollama: brew install ollama && ollama pull qwen3:8b

# 2. Configure environment
cp .env.example .env
# Edit .env — set DB_PASSWORD and CHESSCOM_USER_AGENT at minimum

# 3. Start everything
make up

# 4. Open the app and create your account (your own chess.com username)
open http://localhost:5176/register
```

The Status page shows whether all services are running. The worker writes a heartbeat every
few seconds; if Ollama is reachable, that is shown too.

## Make Targets

| Command       | What it does                                                        |
|---------------|---------------------------------------------------------------------|
| `make up`     | Build and start all services (development: Vite dev server with hot reload) |
| `make prod-up` | Build and start in production mode: nginx serves the built app, sign-in is rate limited ([ADR 0031](docs/adr/0031_local_production_packaging.md)) |
| `make down`   | Stop all services (data is kept)                                    |
| `make logs`   | Tail logs for all services                                          |
| `make test`   | Run all tests (API, worker, worker DB, web, prod web server, scripts) in containers; needs only Docker |
| `make lint`   | Run all linters (ktlint, ruff, eslint + tsc) in containers          |
| `make backup` | Dump the database to `backups/`                                     |
| `make llm-eval` | Ask the configured AI model fixed questions and report how many answers pass the fact check ([ADR 0043](docs/adr/0043_pluggable_ai_models.md)); needs the model running |

The `backup` service also dumps the database daily into `backups/scheduled/`, keeping the newest 7
(`BACKUP_INTERVAL_HOURS`, `BACKUP_KEEP`); it never deletes the manual dumps in `backups/`.

`make help` lists every target. That includes the per-service `test-*`/`lint-*` targets and the faster
host-toolchain `test-local`/`lint-local`. See [docs/local_development.md](docs/local_development.md)
for backups, restore, and the guarded `make clean`.

## Architecture

```
Browser (React + Vite)
        │  /api/*
        ▼
Spring Boot API (port 8084)
        │
        ▼
   PostgreSQL (port 5432) ◄─── Python Worker
                                     │
                               Stockfish (in container)
                               Ollama (host, port 11434)
```

For endgame play-out the API also calls the internal **engine** service (the worker image with a
Stockfish pool, no database, no host port; ADR 0037).

See `docs/architecture_overview.md` for details.

## Documentation

| Document | Contents |
|---|---|
| [docs/plan.md](docs/plan.md) | Shared product scope, architecture, data model, and conventions |
| [docs/plan/](docs/plan/) | Phase-by-phase deliverables, demos, and acceptance checks |
| [docs/architecture_overview.md](docs/architecture_overview.md) | System design and key decisions |
| [docs/data_model.md](docs/data_model.md) | All database tables and columns |
| [docs/api_design.md](docs/api_design.md) | API endpoints and conventions |
| [docs/job_queue.md](docs/job_queue.md) | Job queue design and retry logic |
| [docs/chess_analysis.md](docs/chess_analysis.md) | Stockfish analysis and mistake classification |
| [docs/llm_reviews.md](docs/llm_reviews.md) | LLM review pipeline and validation |
| [docs/frontend.md](docs/frontend.md) | Frontend stack and conventions |
| [docs/worker.md](docs/worker.md) | Python worker design and configuration |
| [docs/testing_strategy.md](docs/testing_strategy.md) | Testing approach per service |
| [docs/local_development.md](docs/local_development.md) | Dev environment setup |
| [docs/adr/](docs/adr/) | Architecture Decision Records |
| [docs/project_review.md](docs/project_review.md) | Current review, stabilization workstreams (S1–S6), and roadmap decisions |

## Build Status

Phase status, including open acceptance gaps, is tracked in **[docs/plan.md §8](docs/plan.md#8-phases)**.
The stabilization plan in [docs/project_review.md](docs/project_review.md) §4 (S1–S6) is done, and
Phases 0–9 are complete. Production packaging ([Phase 9b](docs/plan/phase-9b-production-deployment.md)) is done for running on this machine (`make prod-up`); public deployment is deferred. The UX fixes from the owner's review (workstream S7), Phase 9c (review requests), Phase 10 (onboarding), and Phase 10b (the AI coach), Phase 10c (the training ground), Phase 11 (the evidence-based improvement loop), Phase 12e (data export and scheduled backups), Phase 12c (Lichess sync), Phase 12f (the GPL distribution audit), and Phase 12b (the opening explorer) are done. Every planned phase and every Phase 12 extension is complete; see [the improvement plan](docs/improvement_plan.md).

| Phase | Highlights |
|---|---|
| 0 Walking skeleton | Docker Compose, Flyway, `/api/status`, worker heartbeat, Status page |
| 1 Game library | Incremental chess.com sync, PGN upload, filtered games list, PGN replay |
| 2 Engine analysis | Stockfish analysis, win-probability classification, eval chart, mistake highlighting, clocks |
| 3 Puzzles | Quality-filtered puzzles, click-to-move and drag, hints, restart, attempts persisted |
| 4 LLM reviews | Facts package → Ollama → validated JSON review; regenerate; model/prompt tag |
| 5 Weakness profile | Mistake heuristics, ECO book, phases, rate-per-100 ranking, Train Weakness, optional Maia |
| 6a Practice sessions | Daily and focused sessions on the Train board, Leitner boxes, streak, history, falling/rising trends |
| 6b Calibration and drills | Blended difficulty (engine prior + your results) keeps new puzzles near 70–80% solved; 20 s timed drills |
| 7 App shell and navigation | Sidebar and mobile drawer, activity pill, failed-job retry, job retention, settings, links between every step |
| 8 Accounts and players | Sign-in with DB sessions, CSRF, per-account training, follow and scout opponents, fair job claiming |

## Demos

### Phase 0
`make up`, then open http://localhost:5176/status. Every service is green.

### Phase 1
On **Games**, enter a chess.com username and sync. Open a game and step through it.

### Phases 2–4
Wait for analysis (the job progress shows it), then open a game. The eval chart, highlighted
mistakes, and the AI review appear. Click **Regenerate** for a new review. Open **Train** to solve
puzzles from your games.

### Phase 5
1. Sync games from a chess.com account (or upload PGNs) and allow engine analysis to complete.
2. Navigate to **Weaknesses** (`http://localhost:5176/weaknesses`) in the navigation bar.
3. Review your recurring flaws ranked by error rate per 100 moves, with frequency percentages and severity breakdowns (blunders, mistakes, inaccuracies).
4. Filter by game phase (Opening, Middlegame, Endgame) using the phase filter buttons.
5. Click **Train Weakness** on any weakness card (such as Hanging Piece or Missed Fork) to immediately launch tactical training for that specific category.

### Phase 6a
1. Open **Sessions** (`http://localhost:5176/sessions`). It shows the due reviews, new puzzles,
   day streak, and Leitner box distribution.
2. Click **Start Session**, or **Focus on top weaknesses** to draw only from your top three
   weakness types. Solve some puzzles and fail some. The bar and "Puzzle n of N" show progress.
3. Finish, or click **End session**. The summary shows your score, and the session appears under
   **Recent Sessions**. Failed puzzles are back in box 1 and due again right away. Solved ones
   move up a box.
4. **Weakness Trends** shows each mistake type's rate per 100 moves by month, and whether it is
   falling.

### Phase 6b
1. On **Sessions**, under **Timed Drills**, click **Time-pressure drill**. These are puzzles from
   moves you made with little time on the clock. Each puzzle has a 20-second countdown. Let one
   run out: it shows **Time's up**, counts as a miss, and comes back in box 1. Solve another in
   time.
2. After 5 or more attempts, **Today's Practice** shows your recent success rate and whether new
   puzzles are getting easier, getting harder, or staying on target (70–80%). Over several
   sessions the rate settles in that band.

### Phase 7
1. Move between sections with the sidebar, or press `g` then `s`, `g`, `t`, `w`, `h` or `,`
   (`?` lists them). On a phone, the ☰ button opens the same list in a drawer.
2. Start a sync on **Games** and move to another page: the pill in the header keeps showing the
   sync, then the analysis it queues. When jobs fail, it shows the count. Click it to open
   **Status → Failed jobs**, read the error, and press **Retry**.
3. In a session, answer a puzzle, then click **View original game at move N**. The game opens at
   that move (Games › vs opponent › Move N). Click **Train this game's mistakes** to go back to
   training on that game.
4. On **Weaknesses**, **Start focused session** trains one mistake type. A review's habit to fix
   links to practising that game's mistakes.
5. **Settings** switches the account and sets the board theme, coordinates, sound, and dark mode.
   Done jobs older than `JOB_RETENTION_DAYS` (default 30) are deleted hourly; failed jobs are kept.

### Phase 8
1. Open http://localhost:5176/register and create an account with your own chess.com username.
   The **first** account on an existing database claims the data from before accounts: your
   player becomes yours, every other synced player becomes a player you follow, and your past
   attempts, boxes, and sessions move to your account. Later accounts start empty.
2. Every page now needs a session. Open http://localhost:5176/games in a private window: it sends
   you to **Sign in**, then back to Games.
3. On **Players**, type an opponent's chess.com username and press **Follow & import**. Their games
   sync and analyze (the header pill shows progress). Press **Scout** on their row: Weaknesses shows
   their profile, with a banner saying you are scouting them.
4. Use the switcher in the header (your name ▾) to move between yourself and followed players.
   Train on a followed player's puzzles: the attempts, Leitner boxes, and streak are yours.
5. Register a second account in another browser. It cannot open the first account's games
   (`/games/<id>` shows "not found"), and its training starts empty. If it follows the same
   opponent, it sees the same games but its own progress.
6. **Settings → Account** changes the password (other devices are signed out) and signs out.

### Phase 8b
Severity now depends on the rating band of each game (ADR 0018). A 500-rated player is judged
more leniently than a 1700-rated one: a move that loses 13 win% points is a mistake at 1700 but an
inaccuracy at 500. Bands and thresholds: `docs/chess_analysis.md`, "Rating bands".
1. Restart the worker (`docker compose up --build -d worker`). On start it refreshes each player's
   rating band and re-derives older analyses from their stored evals (no Stockfish). Follow it with
   `docker compose logs -f worker`: the upgrade is done at
   `Classifier upgrade to version 6 finished`.
2. Open **Weaknesses** for a low-rated followed player (switcher in the header), then for a
   higher-rated one. Each profile counts errors at that player's level, so fewer, more important
   moves are flagged than before.
3. The earlier results are kept. Every game's previous run, with its mistakes, stays in
   `analysis_runs` (`derived_from_run_id` links the new run to it):
   `docker compose exec postgres psql -U chess_trainer -d chess_trainer -c "SELECT classifier_version, rating_band, count(*) FROM analysis_runs GROUP BY 1, 2 ORDER BY 1, 2"`

### Phase 9
1. Open http://localhost:5176/ in a private window. The landing page is static: it makes no API
   calls. Under **Try one now**, find the best move for White (drag or click the knight). A wrong
   move can be retried; **Hint** marks the piece.
2. Scroll through **Why Chess Trainer** and the showcase: step through the sample game's replay
   (it opens on the blunder), the win-probability chart, and the sample review.
3. In the footer, open **Licenses**: the GPL-3.0 notices for Stockfish and python-chess and the
   privacy disclosure. Settings → **About** links to the same page.
4. Click **Analyze my games** to register. After signing in, the landing page's header offers
   **Open the app**.
5. Existing games pick up the full Lichess opening book on the next worker start (classifier `7`):
   `docker compose logs worker | grep "Classifier upgrade"`.

### Phase 9c
1. Open an analyzed game. Nothing is requested on page load: click **Get an AI review** and read
   the estimate ("Queued: about a minute").
2. Go to another page. The header pill says "Review queued" / "Writing review"; when it is done,
   the bell shows **1 new**. Open it to jump to the game and read the review.
3. Click **Regenerate** and confirm. The current review stays on screen while the new one is
   written, and is kept: `SELECT revision FROM game_reviews WHERE game_id = '<id>';`

### Phase 10
1. Register a new account with a chess.com username that has public games. You land on
   **Welcome**: fetching, then "Analyzing your 10 most recent games" with an estimate.
2. In under a minute or two you see your most instructive game, and the first review is written
   (the bell announces it too). Click **See the mistake**, or **Solve your first puzzle**.
3. Back on home, the wizard does not come back. Registering a username with no games shows
   **Check again** and **Explore a sample game** instead; **Skip for now** is always there.
4. The quick runs are kept as history: `SELECT depth, status FROM analysis_runs WHERE game_id =
   '<id>' ORDER BY created_at;` shows depth 10, then 14 once the full analysis reaches the game.

### Phase 10b
1. Open an analyzed game. The first time, **How to read the analysis** explains the view (the `?`
   next to "Analyzed" shows it again). Click **Go to your first mistake**: the move is shown next
   to the engine's best move and line, with your winning chances before and after. **Show best
   move** draws it on the board; **Find a better move** lets you try on that position.
2. Under the board, **Ask the coach**: click "Why is this move bad?". The answer arrives in a few
   seconds and uses only the engine's facts (a notice marks one that failed the fact check).
3. Go elsewhere and come back to the move: the conversation is still there.
4. On **Train**, press **Hint** (only the piece is marked; the browser never receives the
   answer), play a move, then ask the coach about the puzzle. In a session, a missed puzzle offers
   **Practice it again**, which is not recorded.
5. The answers are kept with what they were checked against:
   `SELECT role, validation_status, prompt_version, facts_json->>'best_move' FROM coach_messages ORDER BY created_at;`

### Phase 10c
1. Open **Training** (sidebar, or `g` then `l`). **Openings** lists five courses (Ruy Lopez, Italian Game,
   Scotch Game, Scandinavian Defence, London System). **The Ruy Lopez → Start the course.** Read the
   step, step through its lines on the board (a `?` marks a mistake), and solve its practice
   positions. When the last one is solved, **Next step** opens step 2.
2. Leave and come back (or open **Sessions**): **Today in Training** offers **Continue where you
   left off** at step 2.
3. **Themes** lists themes by level with their mastery; one is marked **Learn next**. Practise it:
   each puzzle is labelled as supplementary, from the Lichess puzzle database (CC0), with its
   rating and source. Your Train page, daily queue, and weaknesses do not change.
4. **Master games → Replay with the coach**: the Opera Game (Morphy, 1858) opens in the game view
   with the engine's view of each move and the coach; it has no review, and its source and license
   are shown. (Master games are analyzed in the background after the first start.)
5. Sources and retirements are recorded:
   `SELECT source, license, count(*) FROM puzzles GROUP BY 1, 2;` and
   `SELECT count(*) FROM puzzles WHERE retired_at IS NOT NULL;`


### Phase 11
1. Open **Progress** (sidebar, or `g` then `r`). **Recommended for you** lists what to practise
   next, each with the evidence: "7 hanging piece mistakes in your last 20 games" and links to
   those moves. Recommendations can point to a focused session, a theme, an opening course (if
   your games reach its ECO range), the Opera Game (for opening errors), or the same mistake in a followed
   player's games.
2. **Since you started practising** shows, per practised type, the rate per 100 moves before
   practice and since. With fewer than 10 games or 300 moves on a side it says **Not enough data
   yet** and what is missing; a direction appears only when the difference is clear.
3. Practise one type until it has 5 attempts. If you solve under 60%, or it keeps appearing in
   later games, **Sessions** says the daily session includes extra puzzles for it, and "Focus on top
   weaknesses" starts with it.
4. **How these numbers are made** explains the windows, gates, test, and why nothing claims
   practice caused a change.

### Phase 12e
1. **Settings → Your data → Download your data** saves `chess-trainer-export-<you>-<date>.zip`:
   your games as PGN (open `games.pgn` in any chess program) and your analysis, puzzle attempts,
   schedule, sessions, AI reviews, and coach conversations as JSON. `README.txt` inside explains
   each file.
2. `ls backups/scheduled/` after `docker compose up`: one dump right away, then one a day, keeping
   the newest 7. `docker compose logs backup` shows each one; manual `make backup` dumps in
   `backups/` are never removed.

### Phase 12c
1. **Settings → Account → Lichess account**: enter your Lichess username → **Link**.
2. **Games → Sync new games**: the progress counts new Lichess games; they appear with a Lichess
   mark, are analyzed like chess.com games, and feed your weaknesses and puzzles.
3. Sync again: nothing is duplicated. **Unlink** keeps the games already imported.
4. **Players**: under a player you follow, **+ Add their Lichess account**, then sync them: the
   line reads "Synced: N new games (M from Lichess)", and scouting covers both sites (ADR 0032).

### Phase 12f
1. `docker compose exec api ls /usr/share/doc/chess-trainer` (or `worker`, `web`): `LICENSE` and
   `THIRD_PARTY_NOTICES.md` are in every image.
2. [docs/distribution.md](docs/distribution.md) is the checklist for ever pushing an image.
3. Add a package to `web/package.json` without a notice and run `make test-scripts`: it names the
   package.

### Phase 12b
1. Open **Openings** (sidebar, or `g` then `o`): opening families played by 1000–1399 players in
   your and your followed players' games, by sample size, with mistakes per 100 opening moves.
2. Open a family: its variations, and any mistake that 1000–1399 players repeat from the same
   position, on a board with the played (red) and best (green) move; **See it in a game** opens it.
3. **How this is made** explains the band, the window, and the gates. With few games in the range
   the page says so and links to syncing and following players.

### Phase 22
1. **Status**: the **AI model** row reads "ok", with the model and "On this computer".
2. Compare models: `make llm-eval` asks the model 15 coach questions and writes 5 reviews on
   well-known opening traps, then reports how many answers passed the fact check. Run it again
   after switching models.
3. Use another model: set `LLM_PROVIDER=openai`, `LLM_BASE_URL` (LM Studio:
   `http://host.docker.internal:1234/v1`) and `LLM_MODEL` in `.env`, then run
   `docker compose up -d worker`. A hosted URL shows **blocked** until `LLM_ALLOW_REMOTE=true`
   ([ADR 0043](docs/adr/0043_pluggable_ai_models.md)).
4. Ask the coach about a move: the AI is told where every piece stands. An answer that puts a
   piece on the wrong square, or gives a move to the wrong side, is marked flagged.

### Phase 21
1. Press Tab on any page: **Skip to main content** appears first; Enter moves focus to the page.
   The browser tab names the page ("Games · Chess Trainer").
2. In **Sessions** or **Train**, type the move (`Nf3`, `exd5`, `O-O` or `g1f3`) in **Type your
   move** and press Enter; an illegal move is explained. **Position in words** lists the pieces.
3. Under a chart, **Show as a table**. With the system set to reduce motion, pieces jump.
4. **Settings → Appearance → Text size → Larger**: all text grows, on every page. **Guide**,
   **Status** and **Settings** stay at the bottom of the sidebar, however short the window.
5. **Guide → Keyboard and accessibility** explains all of it.

### Phase 20
1. Open **Guide** (sidebar, or `g` then `u`): topics in groups; search "blunder check".
2. On any page, **How this page works** (top bar) opens that page's topic; each topic ends with
   a link back to the feature and its **Tips**.

### Phase 19a
1. **Plan** → 60 minutes: the plan suggests **Play a practice game (10+5)**, opening Play with
   10+5 chosen. Levels are chess.com rapid ratings (calibrated up to 1300, ADR 0040).
2. Start a 10+0 game and walk away: about 10 minutes later it is lost on time, analyzed, and
   dated when the flag fell, without reopening it.

### Phase 19
1. Open **Play** (sidebar, or `g` then `y`). The level defaults to your rating; pick 15+10 and
   **Your repertoire**, choose a line (for example the London as White), and **Play**. The book
   moves are played for you; your clock starts after them. The engine (the internal `engine`
   service) answers in well under a second.
2. Start another game with **Blunder check** on. After some engine moves you are asked what your
   opponent threatens: play the threatening move with their pieces, or press **No direct
   threat**. The answer shows at once; the score shows at the end.
3. After the game (or **Resign**): **Review it yourself**, then **See the analysis** with the
   engine and coach. The game is labelled *Practice game* and never appears in your games list,
   diagnosis, plan or reports. Other starts: **Play from here** in the repertoire tree, **Play a
   timed game from here** on an endgame lesson, **Play on from here** in your own game.
   Games: `SELECT status, level, result, end_reason, engine_name FROM practice_games;`

### Phase 18
1. Open **Repertoire** (sidebar, or `g` then `k`). As White, under **Add a line**, choose a course
   (for example *London System*) and a line, then **Check this line**. The engine service checks
   each of your moves, cuts the line at your band's depth, and **Add** saves it. Switch to Black
   and do the same with the *Scandinavian Defense*.
2. **On the board**, play a line with a bad move of yours (for example `1.e4 c5 2.Ba6`). The preview
   calls it a mistake with the better move, and saving needs **Save it anyway**. A move that
   conflicts with one you already play is refused: **Remove** it in the tree first.
3. **Drill** asks each due position: play your move. A miss shows your move and the course plan,
   and comes back the next day; a correct answer comes back later.
4. **Deviations** lists the first move of each recent own game that left the repertoire, with its
   cost: **Drill this** for yours, **Add to repertoire** for the opponent's (with the engine's
   reply), **See the game**. The game view (**Add to repertoire** on an opening move), the
   explorer's common mistakes and course pages link here; with positions due, **Plan** shows
   *Drill your repertoire*. Moves: `SELECT color, san, by_side, check_verdict, flagged, removed_at
   FROM repertoire_moves;`

### Phase 17
1. Open **Training → Endgames**. Pick a lesson (for example *The square of the pawn*), read it, and
   click **Play it out**, then **Start**. Push the pawn: the engine (Stockfish, depth 20, in the
   internal `engine` service) replies after each move. Promoting ends it with **Success**; the
   position comes back in a day.
2. In *Mating with the queen*, give the queen away: the play-out ends because the goal is gone. The
   position appears under **Due again**. **Resign** also counts as a failure; **Try again** starts
   a new attempt.
3. **From your games** lists the move that lost or drew each of your recent rapid and daily games
   (Convert it when you were winning, Save it when you were holding). The game view offers the
   same **Convert it** / **Save it** button; play it out, then **Back to the game**.
4. On a 30- or 60-minute day whose plan has an endgame share, **Plan** shows *Endgames: play out
   positions* and counts finished play-outs. Stop the engine (`docker compose stop engine`) and a
   move answers that the engine service is not running; start it again to continue. Attempts:
   `SELECT position_key, status, end_reason, jsonb_array_length(moves) FROM endgame_attempts;`

### Phase 16
1. Open any analyzed game: **Turning points** lists the biggest swings, the move that lost the
   game and missed wins (red dots on the eval chart), with no AI review needed.
2. On your own lost rapid game, click **Review it yourself** (or open **Games → To review** and
   pick a game). The engine, coach and review are hidden. Mark two moments, and on one of your
   moves click **Propose a better move** and drag it. **Submit and reveal** shows which turning
   points you found, which you missed, and the engine's verdict on your moves.
3. Under **Train what you missed**, or on any of your moves, click **🎯 Drill this**: it is now one
   of your puzzles, due now in **Sessions**. Doing it twice reuses the same puzzle.
4. **Games → To review** lists the rapid and daily games of the last 30 days you have not reviewed;
   **Plan** adds a 10-minute game review on 30- and 60-minute days, **Skills** has a
   *Serious games reviewed* bar, and the weekly report shows the time-class mix and the share
   reviewed. Attempts: `SELECT game_id, found, total, created_at FROM self_reviews;`

### Phase 15
1. Sign in: you land on **Plan** (`g` then `d`). Pick **15**, **30** or **60** minutes a day.
   Today's items share that time by what costs you the most points per game: due reviews first,
   then puzzles from your games on your costliest tactical mistakes, a theme, an endgame theme, an
   opening course or the time-pressure drill. Each item has its minutes, its reason and a link.
2. Under **Goal**, set e.g. 1600 rapid by a date. The forecast gives your rating trend and where it
   leads with a likely range, or says how many more rated games it needs. **Skills** shows the
   next milestone's targets (tactics and calculation ratings, blunders per 100 moves, conversion,
   time trouble, opening losses); a bar without data links to where to start.
3. Follow the first item and solve its puzzles: back on **Plan** it shows the count and is ticked
   when done. Finishing every item extends the plan streak; **Sessions** shows the same progress.
4. When a mistake type stays rare for 20 games, Plan says it is closed and gives it less time; it
   reopens if it comes back. Plans are kept per day and revision:
   `SELECT day, revision, minutes, model_version FROM daily_plans;`

### Phase 14
1. Solve puzzles on **Train** (`g` then `t`) without a hint. After each first try, the result
   shows your tactics rating and how it moved, the motif's rating, and the puzzle's rating. The
   badge at the top links to **Progress → Tactics rating**: find-the-move and calculation
   ratings, the rating over time per motif, and each motif's practice link.
2. Use **Calculate a whole line** (Train) or open **Training → Themes → Mate in two**. Switch to
   **Calculate the line**, enter both of your moves and the reply on the board (the pieces stay
   where they are), then **Submit line**. A wrong continuation is marked next to the engine
   line, and the coach can explain the difference.
3. Ratings are versioned and kept as history:
   `SELECT mode, motif, rating_after, system_version FROM tactics_rating_history;`

### Phase 13
1. Open **Weaknesses** (`g` then `w`). **Costing you the most** ranks your mistakes by the points
   they lose per game in your last 50 rapid and daily games ("costs you about a win every 8
   games"). It shows how many games each one turned and links to the costliest moves. Switch to
   **Phase** or **Opening**, then use **Practise it**. Below the ranking: your clock (time trouble,
   losses on time, with a time-pressure drill) and how often you convert won positions.
2. Open **Progress**: **Over time** charts your rating and accuracy per time control and lists
   conversion by month.
3. Open **Reports** (`g` then `e`). Last week's report is created on your first visit after the
   week ends, and the bell shows it. It lists next week's three priorities, each linked to its
   practice, plus the week's games, ratings, practice, and top costs with how each moved.
   **Report on the last 7 days** saves another one; earlier reports are kept.
4. Reports are stored snapshots: `SELECT kind, period_start, model_version FROM weekly_reports;`

### Phase 9b (local production mode)
1. `make prod-up`. `docker compose ps` shows postgres, api, and web healthy; open
   http://localhost:5176 as before.
2. The page is the built app from nginx: in the browser's network panel, scripts arrive gzipped
   with `Cache-Control: immutable`, and every response carries a `Content-Security-Policy`.
3. Sign in with a wrong password seven times in a row: the seventh says "Too many attempts. Wait a
   minute and try again." `localhost:8084` no longer answers; nginx is the only way in.
4. `make up` returns to the dev server. To stay in production mode, set
   `COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml` in `.env`.

## License

Chess Trainer is free software under the GNU General Public License v3.0 or later
([`LICENSE`](LICENSE)). It uses Stockfish and python-chess (both GPL-3.0) and the Lichess opening
dataset (CC0). Every bundled component and its license is listed in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md); the app shows the same at `/licenses`. Every
image carries both files in `/usr/share/doc/chess-trainer/`. Before distributing an image, follow
[docs/distribution.md](docs/distribution.md).
