import { Keys, List, P, Section, Steps, Tips, To, UI } from "@/guide/components";
import type { GuideTopic } from "@/guide/types";

/*
 * The in-app user guide (ADR 0041). Written for players, not developers: what each part is for,
 * how to use it, and how to get the most out of it. AGENTS.md rule 16: a change users can see
 * updates the topic that explains it, in the same change. guide.test.ts checks that every
 * signed-in route has a topic.
 */
export const GUIDE_TOPICS: GuideTopic[] = [
  // --- Getting started --------------------------------------------------------------------
  {
    id: "getting-started",
    group: "Getting started",
    title: "Getting started",
    summary: "What the app does, and your first fifteen minutes with it.",
    keywords: ["welcome", "first", "start", "onboarding", "setup", "chess.com", "sync"],
    routes: ["/welcome"],
    open: { to: "/plan", label: "Open your plan" },
    body: () => (
      <>
        <P>
          This app is a coach built from your own games. It downloads your chess.com games, has a chess engine analyze every
          move, and turns the mistakes that cost you the most into a daily plan: puzzles from your own positions, lessons,
          openings to drill and games to practise.
        </P>
        <Section title="Your first visit">
          <Steps>
            <li>Register with the chess.com username you play under. The <UI>Welcome</UI> page then fetches your recent games.</li>
            <li>Wait for the first quick analysis. The page shows how far it has got and an estimate of the time left.</li>
            <li>Look at your first review and the game the app picks as the most instructive, then solve its puzzle.</li>
            <li>Continue to <To to="/plan">your plan</To>. You can also press <UI>Skip for now</UI> at any point and come back later.</li>
          </Steps>
        </Section>
        <Section title="Getting new games in">
          <P>
            Games are not fetched on their own. After you play, open <To to="/players">Players</To> and press the sync button
            next to your name. New games are analyzed in the background; the activity pill at the top of the page shows the
            work in progress.
          </P>
        </Section>
        <Tips>
          <li>Sync after each playing session, so your plan reflects your latest games.</li>
          <li>The more games are analyzed, the better the app can tell a habit from a one-off slip.</li>
          <li>Start with the <To to="/guide/coaching-loop">coaching loop</To>: it explains how the parts fit together.</li>
          <li>This guide is always at the bottom of the sidebar (<UI>Guide</UI>), and <UI>How this page works</UI> at the top of every page opens the part about that page.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "coaching-loop",
    group: "Getting started",
    title: "The coaching loop",
    summary: "How playing, reviewing, training and measuring fit together.",
    keywords: ["how it works", "loop", "method", "improve", "workflow"],
    routes: [],
    open: { to: "/plan", label: "Open your plan" },
    body: () => (
      <>
        <P>Every part of the app is one step of the same loop. Going round it regularly is what makes you improve.</P>
        <Steps>
          <li><UI>Play</UI> serious games: rapid or slower, on chess.com, or practice games in <To to="/play">Play</To>.</li>
          <li><UI>Review</UI> each game: first on your own with <To to="/guide/self-review">Review it yourself</To>, then with the engine and the coach.</li>
          <li><UI>Train</UI> what the review found: the puzzles from your mistakes, the lessons and the openings in your <To to="/plan">plan</To>.</li>
          <li><UI>Measure</UI>: <To to="/weaknesses">Weaknesses</To>, <To to="/progress">Progress</To> and the <To to="/reports">weekly report</To> show whether the mistakes are getting rarer.</li>
        </Steps>
        <P>
          The plan does the choosing for you: it gives each kind of training time in proportion to how many points that kind
          of mistake costs you per game.
        </P>
        <Tips>
          <li>Little and often beats a long session once a week. Pick a daily time you can keep.</li>
          <li>Review a game before you train on it: finding a mistake yourself makes the lesson stick.</li>
          <li>Every page has a link to the next step. When you are unsure what to do, go back to the plan.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "keyboard",
    group: "Getting started",
    title: "Keyboard and accessibility",
    summary: "Use the app without a mouse, with a screen reader, zoomed in or with less motion.",
    keywords: ["keys", "shortcuts", "keyboard", "navigation", "dark mode", "sidebar", "accessibility", "screen reader",
      "type your move", "position in words", "skip", "reduced motion", "zoom", "blind", "table"],
    routes: [],
    body: () => (
      <>
        <P>
          Everything in the app works with the keyboard alone, and with a screen reader. You can play every move by typing
          it, hear any board as a list of pieces, and read every chart as a table.
        </P>
        <Section title="Playing moves without the mouse">
          <Steps>
            <li>Under any board you can move on, find <UI>Type your move</UI>.</li>
            <li>Type the move and press Enter or <UI>Play</UI>. Write it the usual way, like <code>e4</code>, <code>Nf3</code>, <code>exd5</code>, <code>O-O</code> or <code>e8=Q</code>, or as two squares, like <code>g1f3</code>.</li>
            <li>A move that is not legal is not played, and you are told why. When two pieces can make the move, add the starting file or rank, like <code>Nbd2</code>.</li>
          </Steps>
          <P>A typed move counts exactly like a dragged or clicked one, in puzzles, drills, play-outs and practice games.</P>
        </Section>
        <Section title="Reading the board">
          <List>
            <li>Open <UI>Position in words</UI> under a board to read each side's pieces by square, and whose move it is.</li>
            <li>A screen reader announces each move as it is played, yours and your opponent's.</li>
            <li>In practice games and timed puzzles, you hear when your clock reaches 1 minute, 30 seconds and 10 seconds.</li>
            <li>Under each chart, <UI>Show as a table</UI> gives the same numbers.</li>
          </List>
        </Section>
        <Section title="Moving around">
          <List>
            <li>Press Tab once on any page: <UI>Skip to main content</UI> appears first and jumps past the menu.</li>
            <li>Press <Keys keys={["g"]} /> and then a section's key to jump there: <Keys keys={["g", "d"]} /> for the plan, <Keys keys={["g", "u"]} /> for this guide. Hover over a sidebar item to see its key.</li>
            <li>Press <Keys keys={["?"]} /> for the full list of shortcuts.</li>
            <li>In a game, the arrow keys step through the moves: left and right one move, up and down to the start and the end.</li>
            <li>The sun and moon button in the top bar switches between light and dark mode. The sidebar can be collapsed with the button at its bottom.</li>
          </List>
        </Section>
        <Section title="Seeing and motion">
          <List>
            <li>If text is hard to read, choose <UI>Large</UI> or <UI>Larger</UI> under <UI>Text size</UI> in <To to="/settings">Settings</To>. It makes everything bigger and stays set.</li>
            <li>The app also works zoomed in to 200% and more; the menu moves behind the <UI>Open menu</UI> button.</li>
            <li>If your system is set to reduce motion, pieces jump instead of sliding and nothing animates.</li>
            <li>The board colours and piece style can be changed in <To to="/settings">Settings</To>.</li>
          </List>
        </Section>
        <Tips>
          <li>Every page has a <UI>How this page works</UI> link at the top (<UI>Help</UI> on a narrow screen) that opens its guide topic.</li>
          <li>Typing moves is good practice even with a mouse: it trains you to name squares, which helps you read games and calculate.</li>
        </Tips>
      </>
    ),
  },

  // --- Daily training ---------------------------------------------------------------------
  {
    id: "plan",
    group: "Daily training",
    title: "Your daily plan",
    summary: "Today's training, chosen from what costs you the most, with goals and a forecast.",
    keywords: ["plan", "today", "goal", "minutes", "streak", "forecast", "milestone", "home"],
    routes: ["/plan"],
    open: { to: "/plan", label: "Open your plan" },
    body: () => (
      <>
        <P>
          The plan is your home page. Each day it lists a few items, each with its minutes, a target and a link that starts it.
          The items come from your games: the kind of mistake that costs you the most points gets the most time.
        </P>
        <Section title="How to use it">
          <Steps>
            <li>Choose how many minutes a day you can train: 15, 30 or 60.</li>
            <li>Work down the list. Each item shows how much is done; it is ticked when you reach its target.</li>
            <li>Set a goal: a rating to reach, in a time class, by a date. The forecast shows where your current trend leads, with its uncertainty, or says how many more games it needs.</li>
          </Steps>
        </Section>
        <Section title="What you will see">
          <List>
            <li><UI>Due reviews</UI>: puzzles you solved before, coming back at the right time to stay learned.</li>
            <li>Tactics, endgame, opening and clock items, sized by what they cost you.</li>
            <li><UI>Review one of your games yourself</UI>, when a serious game is waiting for review.</li>
            <li><UI>Play a practice game (10+5)</UI> on 60-minute days, unless you played one yesterday or today.</li>
            <li>Skill bars towards your next milestone, and a note when a weakness has closed or come back.</li>
          </List>
        </Section>
        <Tips>
          <li>Keep the streak going with a short day rather than skipping one: 15 minutes still counts.</li>
          <li>A goal makes the plan train for the time class you care about. Without one, it uses rapid.</li>
          <li>When a weakness is marked closed, its time goes to the next one. That is the plan working, not a bug.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "sessions",
    group: "Daily training",
    title: "Practice sessions",
    summary: "Puzzles from your own games, with reviews spaced so they stick.",
    keywords: ["sessions", "puzzles", "practice", "due", "spaced repetition", "timed", "drills", "streak"],
    routes: ["/sessions"],
    open: { to: "/sessions", label: "Start a session" },
    body: () => (
      <>
        <P>
          A session is a short set of puzzles taken from positions in your own games where you went wrong. You play the move you
          should have played. Puzzles you solve come back after longer and longer gaps; puzzles you miss come back soon.
        </P>
        <Section title="How to use it">
          <Steps>
            <li>Open <UI>Sessions</UI>. <UI>Today's Practice</UI> shows the due reviews and new puzzles.</li>
            <li>Find the best move and play it: drag the piece, click it and then its square, or type it in <UI>Type your move</UI>. If you are stuck, <UI>Hint</UI> highlights the piece to move.</li>
            <li>After a puzzle, <UI>View original game</UI> opens the game at that moment, so you can see how it happened.</li>
          </Steps>
        </Section>
        <P>
          <UI>Timed Drills</UI> train decisions under the clock, using positions where you went wrong in time trouble. Links from
          other pages can start a session focused on one kind of mistake or one game.
        </P>
        <Tips>
          <li>Do your due reviews first: they are the cheapest points to keep.</li>
          <li>Say the move and the reason before you play it. Puzzles from your own games teach most when you know why you missed them.</li>
          <li>The number on <UI>Sessions</UI> in the sidebar is how many reviews are due.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "train",
    group: "Daily training",
    title: "Train: tactics and calculation",
    summary: "Find-the-move puzzles, your tactics rating, and calculating whole lines.",
    keywords: ["train", "tactics", "rating", "calculation", "calculate", "puzzle", "motif"],
    routes: ["/train"],
    open: { to: "/train", label: "Open Train" },
    body: () => (
      <>
        <P>
          <UI>Train</UI> serves one puzzle after another from your games. Each answer moves your tactics rating, overall and per
          motif (forks, pins, missed mates…), so you can see which patterns you already see and which you miss.
        </P>
        <P>
          <UI>Calculate a whole line</UI> asks for every move of a combination, not just the first. It trains the skill that
          decides real games: seeing the position a few moves ahead.
        </P>
        <Tips>
          <li>Accuracy before speed: a fast wrong answer teaches a bad habit.</li>
          <li>Your weakest motifs are on <To to="/progress#tactics">Progress</To>; the training ground has themed practice for each.</li>
        </Tips>
      </>
    ),
  },

  // --- Your games -------------------------------------------------------------------------
  {
    id: "games",
    group: "Your games",
    title: "Games and the analysis",
    summary: "Your games list, the engine's analysis, the coach and the AI review.",
    keywords: ["games", "analysis", "engine", "evaluation", "chart", "coach", "ai review", "blunder", "mistake", "drill", "convert"],
    routes: ["/games", "/games/:id"],
    open: { to: "/games", label: "Open your games" },
    body: () => (
      <>
        <P>
          <UI>Games</UI> lists every synced game with its result and analysis status. Open one to replay it with the engine's
          evaluation chart and every move classified: best, good, inaccuracy, mistake or blunder. Mistake sizes are judged for
          your rating band, so what counts as a blunder matches your level.
        </P>
        <Section title="In a game">
          <List>
            <li>Click a point on the evaluation chart, or use the arrow keys, to jump to a move. The engine's best line is shown for each position.</li>
            <li><UI>Turning points</UI> mark the moments the game swung.</li>
            <li>Ask the coach a question about the position in <UI>Your question</UI>. Its answers are built on the engine's facts.</li>
            <li><UI>Get an AI review</UI> writes a summary of the game: what went well, the key moments and a habit to fix. It runs on the AI model set up for this app, so it can take a minute.</li>
            <li><UI>Drill this</UI> on one of your mistakes turns it into a puzzle for your sessions.</li>
            <li><UI>Convert it</UI> or <UI>Save it</UI> on a decisive moment lets you play the position out against the engine.</li>
            <li><UI>Play on from here</UI> starts a timed practice game from the position you are looking at.</li>
            <li><UI>Train this game's mistakes</UI> starts a session with the puzzles from this game.</li>
          </List>
        </Section>
        <P>The <UI>To review</UI> tab lists your recent serious games that you have not reviewed yourself yet.</P>
        <Tips>
          <li>Review before you read: use <To to="/guide/self-review">Review it yourself</To> first, then compare with the engine.</li>
          <li>Look at the move before the blunder, not only the blunder: what you missed there is usually the lesson.</li>
          <li>AI reviews can be wrong about details. The engine's numbers are the facts; the review is the explanation.</li>
          <li>The AI is told where every piece stands, and each review and coach answer is checked against the board and the engine: moves, numbers, and which piece is on which square. One that fails the check is marked <UI>flagged</UI>; read it with care.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "self-review",
    group: "Your games",
    title: "Review it yourself",
    summary: "Find the turning points of your game before the engine shows them.",
    keywords: ["self review", "review it yourself", "turning points", "better move", "reveal"],
    routes: [],
    open: { to: "/games?tab=review", label: "Games waiting for your review" },
    body: () => (
      <>
        <P>
          Strong players review their games on their own before switching on an engine. <UI>Review it yourself</UI> hides the
          evaluation, the classifications and the coach until you have said where you think the game turned.
        </P>
        <Steps>
          <li>Open a game from the <UI>To review</UI> tab, or press <UI>Review it yourself</UI> in a game.</li>
          <li>Step through the moves. At a moment you think mattered, press <UI>Mark this moment</UI>.</li>
          <li>Optionally propose the move you should have played with <UI>Propose a better move</UI>.</li>
          <li>Press <UI>Submit and reveal</UI>. You see which turning points you found, which you missed, and how the engine grades your better moves.</li>
        </Steps>
        <Tips>
          <li>Aim to find the moments, not the exact moves: spotting when the game turned is the habit that transfers to your play.</li>
          <li>Use <UI>Drill this</UI> on the moments you missed, so they come back as puzzles.</li>
        </Tips>
      </>
    ),
  },

  // --- Study ------------------------------------------------------------------------------
  {
    id: "training-ground",
    group: "Study",
    title: "The training ground",
    summary: "Opening courses, themed tactics, endgames and annotated master games.",
    keywords: ["training", "courses", "themes", "master games", "lessons", "study", "lichess puzzles"],
    routes: ["/training", "/training/courses/:courseId", "/training/themes/:themeId"],
    open: { to: "/training", label: "Open the training ground" },
    body: () => (
      <>
        <P>The training ground is for study, when you have more time than the daily plan needs. Its tabs:</P>
        <List>
          <li><UI>Openings</UI>: short courses. Each step explains an idea, shows the lines on a board and ends with positions to practise. A course remembers where you stopped.</li>
          <li><UI>Themes</UI>: practice for one tactical motif, with extra puzzles from Lichess's free database. These are marked with their source and do not count in your weaknesses.</li>
          <li><UI>Endgames</UI>: lessons and positions to play out; see <To to="/guide/endgames">Endgames</To>.</li>
          <li><UI>Master games</UI>: annotated games that show a plan or technique in action.</li>
        </List>
        <P>The top of the page suggests what to study next, based on your games.</P>
        <Tips>
          <li>Study the theme behind your costliest mistake type first; <To to="/weaknesses">Weaknesses</To> shows which one that is.</li>
          <li>At club level, a few solid opening ideas are worth more than long memorized lines.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "endgames",
    group: "Study",
    title: "Endgames and converting wins",
    summary: "Endgame lessons, playing positions out against the engine, and winning won games.",
    keywords: ["endgame", "convert", "save", "play it out", "technique", "won position"],
    routes: ["/training/endgames/:lessonId", "/training/endgames/play"],
    open: { to: "/training?tab=endgames", label: "Open the endgames" },
    body: () => (
      <>
        <P>
          Many games are lost after being won. The endgames section teaches the positions every player needs and lets you play
          them out against the engine until you can do it reliably.
        </P>
        <Steps>
          <li>Open a lesson in <UI>Training</UI>, <UI>Endgames</UI>. Read the idea, then press <UI>Play it out</UI> on a position.</li>
          <li>Reach the goal (win or draw) within the move limit. The engine defends well, and the page shows your winning chances as you go.</li>
          <li>If it goes wrong, <UI>Try again</UI>. Positions you have not mastered come back on later days.</li>
        </Steps>
        <P>
          <UI>Convert it</UI> and <UI>Save it</UI> in your own games turn a decisive moment into a position to play out here.
          <UI> Play a timed game from here</UI> on a lesson position starts a practice game with the clock.
        </P>
        <Tips>
          <li>Learn the technique first in the lesson, then play it out: guessing your way through teaches little.</li>
          <li>Your conversion rate on <To to="/weaknesses">Weaknesses</To> shows whether it is paying off in your games.</li>
        </Tips>
      </>
    ),
  },

  // --- Openings ---------------------------------------------------------------------------
  {
    id: "repertoire",
    group: "Openings",
    title: "Your opening repertoire",
    summary: "Build your lines, drill them, and see where your games leave them.",
    keywords: ["repertoire", "openings", "lines", "drill", "deviations", "tree", "preparation"],
    routes: ["/repertoire"],
    open: { to: "/repertoire", label: "Open your repertoire" },
    body: () => (
      <>
        <P>
          The repertoire is your own opening book, one for White and one for Black: the moves you play, and your prepared
          replies to what opponents play.
        </P>
        <Section title="Building it">
          <List>
            <li>Add lines from a course, from your own games, from the openings explorer, or by playing them on the board.</li>
            <li>The engine checks every move you add. A move it calls a mistake is only saved if you confirm it on purpose.</li>
            <li>Lines stop at a depth that suits your rating; the preview shows where a line is cut.</li>
          </List>
        </Section>
        <Section title="Using it">
          <List>
            <li><UI>Drill</UI> shows the positions that are due and asks for your move, with the course's explanation after each answer.</li>
            <li><UI>Deviations</UI> lists where your recent games left the repertoire, by you or your opponent, costliest first, with <UI>Drill this</UI> and <UI>Add to repertoire</UI>.</li>
            <li><UI>Play from here</UI> on a move starts a practice game from that line.</li>
          </List>
        </Section>
        <Tips>
          <li>Prepare replies to the moves your opponents actually play; the deviations tab tells you which those are.</li>
          <li>Drill little and often. A line you can recall under the clock is worth more than three you have only read.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "explorer",
    group: "Openings",
    title: "The openings explorer",
    summary: "The opening mistakes players at your level make most often.",
    keywords: ["explorer", "openings", "common mistakes", "families", "variations"],
    routes: ["/explorer"],
    open: { to: "/explorer", label: "Open the explorer" },
    body: () => (
      <>
        <P>
          <UI>Openings</UI> collects the opening mistakes that club players make most often in the games of you and the players
          you follow, grouped by opening family and variation. Each mistake shows the position, the move played and the better
          one, and links to a real game at that moment.
        </P>
        <Tips>
          <li>Add the better move to your repertoire straight from the explorer, so the lesson becomes part of your preparation.</li>
          <li>Following a few players at your level makes the explorer richer; see <To to="/guide/players">Players</To>.</li>
          <li><UI>How this is made</UI> on the page explains what is counted.</li>
        </Tips>
      </>
    ),
  },

  // --- Play -------------------------------------------------------------------------------
  {
    id: "play",
    group: "Play",
    title: "Practice games against the engine",
    summary: "Rapid games against an opponent at your level, with a blunder check.",
    keywords: ["play", "practice game", "engine", "opponent", "level", "clock", "blunder check", "threat", "time control"],
    routes: ["/play"],
    open: { to: "/play", label: "Open Play" },
    body: () => (
      <>
        <P>
          <UI>Play</UI> gives you rapid games against an engine that plays like a person at the level you choose. Practice games
          are analyzed like your other games and can be reviewed, but they never count in your rated statistics.
        </P>
        <Section title="Starting a game">
          <Steps>
            <li>Choose the opponent level. It starts at your rating. Levels are chess.com rapid ratings: up to 1300 they are matched to how players of that rating play in your games; above 1300 they are an estimate.</li>
            <li>Choose a time control: 10+0, 10+5, 15+10 or 30+0.</li>
            <li>Choose where to start: the normal position, a line from your repertoire, a course line or an endgame position. Links from your games and lessons can start from their position.</li>
            <li>Turn on <UI>Blunder check</UI> if you want to train looking for threats.</li>
          </Steps>
        </Section>
        <Section title="During the game">
          <List>
            <li>Your clock runs on your turn. If it runs out, you lose on time, even if you have closed the page.</li>
            <li>With the blunder check on, you are sometimes asked what your opponent threatens before you move. Play the threatening move with their pieces on the board, or press <UI>No direct threat</UI>.</li>
            <li><UI>Resign</UI> ends the game as a loss.</li>
          </List>
        </Section>
        <P>When the game ends, <UI>Review it yourself</UI> and <UI>See the analysis</UI> open the stored game.</P>
        <Tips>
          <li>Play at or slightly above your rating. Winning every game teaches little; losing every game teaches less.</li>
          <li>Use the blunder check until naming the threat becomes a habit, then play without it.</li>
          <li>Start from your repertoire to practise the middlegames your openings lead to.</li>
        </Tips>
      </>
    ),
  },

  // --- Progress ---------------------------------------------------------------------------
  {
    id: "weaknesses",
    group: "Progress",
    title: "Weaknesses: what costs you points",
    summary: "Your mistakes ranked by the points they cost you per game.",
    keywords: ["weaknesses", "costs", "points", "clock", "time trouble", "conversion", "mistake types"],
    routes: ["/weaknesses"],
    open: { to: "/weaknesses", label: "Open your weaknesses" },
    body: () => (
      <>
        <P>
          <UI>Costing you the most</UI> ranks your mistakes by how many points they cost you per game, by type, phase of the
          game and opening. Each entry shows your costliest examples and a link to practise it.
        </P>
        <List>
          <li>The clock profile shows how you use your time and how often you get into time trouble, with a timed drill.</li>
          <li>Conversion and save rates show how often you win won positions and hold lost ones.</li>
          <li><To to="/progress">Progress</To> shows whether each type of mistake is getting rarer.</li>
        </List>
        <Tips>
          <li>Fix the top entry first. Points per game, not the number of mistakes, is what moves your rating.</li>
          <li>Numbers settle after enough games; a type with only a few examples may be chance.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "progress",
    group: "Progress",
    title: "Progress over time",
    summary: "Your rating, accuracy and tactics rating over time, and whether training works.",
    keywords: ["progress", "trends", "rating", "accuracy", "tactics rating", "recommendations", "evidence"],
    routes: ["/progress"],
    open: { to: "/progress", label: "Open Progress" },
    body: () => (
      <>
        <P>
          <UI>Progress</UI> shows your rating and accuracy over time per time class, your conversion by month, and your tactics
          ratings by motif. For each kind of mistake you practise, it compares how often you made it before and since, and says
          when there is not enough data yet.
        </P>
        <Tips>
          <li>Look at months, not days: ratings move up and down by chance from game to game.</li>
          <li>A mistake type that is not getting rarer despite practice is worth a closer look in your games.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "reports",
    group: "Progress",
    title: "Weekly reports",
    summary: "A snapshot of your week and the priorities for the next one.",
    keywords: ["reports", "weekly", "summary", "priorities"],
    routes: ["/reports"],
    open: { to: "/reports", label: "Open the reports" },
    body: () => (
      <>
        <P>
          Each week the app saves a report: your games and ratings, your training, conversion, the mistakes that cost you most
          and how they moved, and next week's priorities, each linked to practice. <UI>Report on the last 7 days</UI> makes one
          now.
        </P>
        <Tips>
          <li>Read the report at the start of the week and take its first priority as your focus.</li>
        </Tips>
      </>
    ),
  },

  // --- Account and help -------------------------------------------------------------------
  {
    id: "players",
    group: "Account and help",
    title: "Players: you and the players you follow",
    summary: "Sync your games, follow and scout other players, link Lichess accounts.",
    keywords: ["players", "follow", "scout", "opponent", "sync", "lichess", "switch player"],
    routes: ["/players"],
    open: { to: "/players", label: "Open Players" },
    body: () => (
      <>
        <P>
          <UI>Players</UI> lists your own player and the players you follow. Press the sync button next to a player to fetch
          their new games.
        </P>
        <List>
          <li>Follow a player by their chess.com username to study them: an upcoming opponent, a friend, or a player you admire.</li>
          <li>The player switcher in the top bar changes whose games you are looking at. Your plan, weaknesses and progress always use your own games.</li>
          <li>A followed player can have a Lichess account linked, so both accounts are synced together. Your own Lichess account is linked in <To to="/settings">Settings</To>.</li>
        </List>
        <Tips>
          <li>Before a match, follow your opponent and look at their openings and weaknesses.</li>
        </Tips>
      </>
    ),
  },
  {
    id: "settings",
    group: "Account and help",
    title: "Settings and your data",
    summary: "Your account, how the board and text look, sound, and a download of all your data.",
    keywords: ["settings", "account", "password", "export", "download", "data", "privacy", "lichess", "sign out",
      "text size", "font", "bigger", "board theme", "pieces", "coordinates", "sound", "dark mode"],
    routes: ["/settings"],
    open: { to: "/settings", label: "Open Settings" },
    body: () => (
      <>
        <List>
          <li>Change your password or sign out.</li>
          <li>Link your Lichess account, so your Lichess games are synced and analyzed with your chess.com games.</li>
          <li><UI>Your data</UI> downloads everything the app stores about you in one file.</li>
          <li><UI>Board</UI>: the board theme, the piece style, and whether <UI>Coordinates</UI> are shown.</li>
          <li><UI>Sound effects</UI> play short tones for moves and results.</li>
          <li><UI>Appearance</UI>: <UI>Dark mode</UI>, and <UI>Text size</UI> (<UI>Default</UI>, <UI>Large</UI> or <UI>Larger</UI>), which makes all text bigger on every page.</li>
        </List>
        <Tips>
          <li>These settings are kept in this browser. On another device, set them again.</li>
        </Tips>
        <P>The <To to="/licenses">licenses and privacy</To> page explains what the app keeps and the software it uses.</P>
      </>
    ),
  },
  {
    id: "troubleshooting",
    group: "Account and help",
    title: "Status and troubleshooting",
    summary: "What to check when games, analysis or reviews do not appear.",
    keywords: ["status", "troubleshooting", "problem", "error", "failed", "retry", "not working", "stuck", "slow"],
    routes: ["/status"],
    open: { to: "/status", label: "Open Status" },
    body: () => (
      <>
        <P>
          <UI>Status</UI> shows whether the app's parts are running (the API, the database, the background worker and the AI
          model) and lists background work that failed, with a retry button.
        </P>
        <List>
          <li><UI>No new games:</UI> sync from <To to="/players">Players</To>. Games appear once chess.com has published them.</li>
          <li><UI>Analysis takes long:</UI> every move is analyzed by the engine; a large first sync takes a while. The activity pill shows progress.</li>
          <li><UI>No AI review:</UI> AI reviews and coach answers need the AI model to be running. Without it, everything else still works.</li>
          <li><UI>The AI model row</UI> names the model and says whether it runs <UI>On this computer</UI> or is hosted elsewhere. A hosted model only gets your games' facts and questions if it has been allowed; until then the row says <UI>blocked</UI> and nothing is sent.</li>
          <li><UI>Practice moves or play-outs fail:</UI> the page says the engine is not running. It needs to be started with the rest of the app.</li>
          <li><UI>Something failed:</UI> press retry on Status. If it fails again, the error shown there says why.</li>
        </List>
      </>
    ),
  },
  {
    id: "tips",
    group: "Getting started",
    title: "Getting the most out of the app",
    summary: "Habits that turn the app's analysis into rating points.",
    keywords: ["tips", "advice", "best practice", "improve faster", "routine", "habits"],
    routes: [],
    open: { to: "/plan", label: "Open your plan" },
    body: () => (
      <>
        <Section title="A weekly routine">
          <Steps>
            <li>Play a few serious games: 15+10 or slower gives you time to think and to learn from your mistakes.</li>
            <li>Sync, then review each game yourself before looking at the engine.</li>
            <li>Do your plan every day, even on short days.</li>
            <li>Read the weekly report and take its first priority as the week's focus.</li>
          </Steps>
        </Section>
        <Tips>
          <li>Train on your own mistakes before anything else. Generic puzzles help, but your own positions are the ones you will meet again.</li>
          <li>Blitz and bullet are fun but teach little; the plan uses your serious games for a reason.</li>
          <li>Before every move in your games, ask what your opponent threatens. The blunder check in <To to="/play">Play</To> trains exactly this.</li>
          <li>Win won games: practise converting in <To to="/guide/endgames">Endgames</To> rather than learning more openings.</li>
          <li>Keep an eye on the clock profile on <To to="/weaknesses">Weaknesses</To>; time trouble turns good positions into losses.</li>
        </Tips>
      </>
    ),
  },
];
