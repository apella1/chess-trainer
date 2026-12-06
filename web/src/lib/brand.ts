/**
 * Centralized brand and content constants.
 *
 * All volatile text — app name, tagline, feature descriptions, page titles,
 * localStorage keys — lives here. Change a value in this file and it propagates
 * everywhere. Never hardcode these strings in JSX.
 */

export const APP = {
  /** Short app name shown in nav, landing page, page title */
  name: "Chess Trainer",

  /** One-line value proposition on the landing page */
  tagline: "Train on your own games — not generic puzzles.",

  /** Icon/emoji used in nav and favicon context */
  icon: "♟",

  /** Full page title (shown in browser tab) */
  pageTitle: "Chess Trainer",

  /** Meta description for SEO/social */
  metaDescription:
    "Chess Trainer — Train on your own chess games. Import from chess.com, get engine analysis, puzzles from your mistakes, and AI-powered reviews.",
} as const;

/** Public links (footer, licenses page). The repository is public; the app itself runs locally. */
export const LINKS = {
  repository: "https://github.com/apella1/chess-trainer",
  docs: "https://github.com/apella1/chess-trainer/tree/main/docs",
  license: "https://github.com/apella1/chess-trainer/blob/main/LICENSE",
  notices: "https://github.com/apella1/chess-trainer/blob/main/THIRD_PARTY_NOTICES.md",
} as const;

/** Copy for the public landing page (Phase 9). Facts about the app only; no user data. */
export const LANDING = {
  heroTitle: "Your mistakes, your puzzles, your coach.",
  heroBody:
    "Chess Trainer analyzes your chess.com games with Stockfish, judges each move at your rating, " +
    "turns your real mistakes into puzzles, and writes plain-English reviews with a local AI. " +
    "Built for 1000–1400 rapid players who want to know what to work on next.",
  primaryCta: "Analyze my games",
  secondaryCta: "Try a puzzle",
  demoTitle: "Try one now",
  demoBody:
    "A position like the ones the app finds in your games. Black just played …a6, attacking your " +
    "knight. White to move: find the best move.",
  pillarsTitle: "Why Chess Trainer",
  showcaseTitle: "What you get for every game",
  showcaseBody:
    "Everything below comes from one sample game between two 1100-rated players, analyzed by the " +
    "same pipeline the app runs on your games.",
  closingTitle: "Ready to see your own patterns?",
  closingBody: "Create an account with your chess.com username. Your games import and analyze on this machine.",
} as const;

export const PILLARS = [
  {
    icon: "🎚️",
    title: "Mistakes at your level",
    desc: "A move is judged by the rating you played it at. At 1100 a small slip is not a blunder, so the profile shows the habits that actually cost you games.",
  },
  {
    icon: "🧩",
    title: "Puzzles from your own games",
    desc: "Every puzzle is a position where you went wrong, with one clearly best move. Spaced repetition brings back the ones you miss.",
  },
  {
    icon: "🏠",
    title: "Local AI reviews",
    desc: "A language model running on your own computer turns engine facts into coaching. It never invents evaluations, and your games never leave the machine.",
  },
  {
    icon: "📈",
    title: "Evidence, not guesses",
    desc: "Weaknesses are counted by type and phase across all your games, and practice sessions show whether they are shrinking.",
  },
] as const;

/** A sample review for the showcase. Written from the sample game's engine facts (landingSamples). */
export const SAMPLE_REVIEW = {
  summary:
    "A calm Italian Game that turned on one capture. Up to move 15 you kept the position balanced. " +
    "Then 15…Nxe4 grabbed the e4 pawn. After 16.Nxe4 Rxe4 17.Rxe4 the trades left you a rook down for a pawn.",
  keyMoment: "15…Nxe4 — blunder. Your winning chances dropped from 47% to 17%. 15…d5 kept the game level.",
  lesson:
    "Count attackers and defenders before you capture. Two attackers (Nf6, Re6) against two defenders " +
    "(Ng3, Re1) is not enough: the defender makes the last capture.",
} as const;

/** Privacy disclosure for the footer and the licenses page. Must stay true for the local app. */
/**
 * The one attribution text (ADR 0029): the landing footer, Settings → About, and /licenses all use
 * it, so they cannot drift from each other or from THIRD_PARTY_NOTICES.md.
 */
export const ATTRIBUTION = {
  license: "GNU GPL v3.0 or later",
  engines: "Stockfish and python-chess",
  data: "Opening names and supplementary puzzles come from Lichess (CC0); the master games are in the public domain.",
} as const;

export const PRIVACY = [
  "Your data stays on the computer that runs Chess Trainer: games, analysis, puzzles, and progress are stored in its local PostgreSQL database.",
  "Games are imported from chess.com's public API for the usernames you enter, and from Lichess's public API for a Lichess account you link. Nothing is sent to either site except those requests.",
  "AI reviews and coach answers are written by a model on the same computer (Ollama by default). The owner can choose a hosted AI service instead; only then are a game's facts and your coach questions sent to that service, which may charge for it. The Status page shows which model is in use and where it runs.",
  "Passwords are stored only as BCrypt hashes. There are no analytics, ads, or third-party trackers.",
] as const;

/** The welcome wizard (ADR 0021): how a game becomes practice. */
export const WELCOME = {
  title: "Welcome",
  subtitle: "Your first review and your first personal puzzle, from your own games",
  explainer: [
    { title: "Your games", body: "We import your chess.com games and start with the most recent ones." },
    { title: "Engine evidence", body: "Stockfish checks every move and finds where you lost winning chances." },
    { title: "Your weaknesses", body: "Mistakes are grouped by type, so patterns across games stand out." },
    { title: "Practice", body: "Each mistake becomes a puzzle from your own position, repeated until it sticks." },
  ],
} as const;

/** The AI coach (ADR 0022). */
export const COACH = {
  TITLE: "Ask the coach",
  EMPTY: "Ask why a move is good or bad, what the threat was, or what to look for next time.",
  PLACEHOLDER: "Why was this move a mistake?",
  GROUNDING: "Answers use only the engine's facts for this position.",
  MOVE_SUGGESTIONS: ["Why is this move bad?", "Why is the engine's move better?", "What should I look for next time?"],
  GOOD_MOVE_SUGGESTIONS: ["Why is this move good?", "What was the threat here?"],
  PUZZLE_SUGGESTIONS: ["Why does this move work?", "What was my mistake in the game?", "What pattern should I remember?"],
} as const;

/** The game view's "How to read the analysis" guide (Phase 10b). */
export const ANALYSIS_GUIDE = {
  TITLE: "How to read the analysis",
  STEPS: [
    { title: "Step through the game", body: "Use the arrows, the ← → keys, or click a move. Red and orange moves lost winning chances." },
    { title: "Compare with the engine", body: "Under the board you see your move next to the engine's best move and its line. Show it on the board with the arrow." },
    { title: "Read the chart", body: "The chart is your winning chances over the game. Sharp drops are the moments worth studying." },
    { title: "Ask the coach", body: "Ask why a move was bad, what the threat was, or what to look for next time. Answers use only the engine's facts." },
  ],
} as const;

export const PAGES = {
  status: {
    title: "System status",
    subtitle: "Service health and connectivity",
  },
} as const;

// Keys keep the legacy "tempo-" prefix on purpose: renaming them would silently reset every
// existing browser's saved player and theme. The product name is "Chess Trainer".
export const STORAGE_KEYS = {
  username: "tempo-username",
  usernameEvent: "chess-trainer-username-change",
  theme: "tempo-theme",
  themeEvent: "tempo-theme-change",
  darkMode: "tempo-dark-mode",
  // Keys added after the rename use the product name.
  preferences: "chess-trainer-preferences",
  preferencesEvent: "chess-trainer-preferences-change",
  sidebarCollapsed: "chess-trainer-sidebar-collapsed",
  sidebarEvent: "chess-trainer-sidebar-change",
  /** sessionStorage: the sync this tab started, so the activity pill can follow it anywhere. */
  activeSync: "chess-trainer-active-sync",
  activeSyncEvent: "chess-trainer-active-sync-change",
  /** A hint (not proof) that this browser has a session: public pages offer "Open the app". */
  signedInHint: "chess-trainer-signed-in",
  signedInHintEvent: "chess-trainer-signed-in-change",
  /** Set once the game view's analysis guide is dismissed; the ? button shows it again. */
  analysisGuideSeen: "chess-trainer-analysis-guide-seen",
  analysisGuideEvent: "chess-trainer-analysis-guide-change",
} as const;
