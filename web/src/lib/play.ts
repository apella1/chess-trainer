import type { PlayColor, PracticeGame, StartKind } from "@/types/play";

/** The clock shown now: the stored one, minus the running turn's time when it is that side's turn. */
export function liveClockMs(game: PracticeGame, side: "player" | "engine", nowMs: number): number {
  const stored = side === "player" ? game.playerClockMs : game.engineClockMs;
  if (game.turn !== side) return stored;
  // The server's clock, not the browser's, started the turn: measure from the server's "now".
  const offset = Date.parse(game.serverNow) - Date.parse(game.turnStartedAt);
  // A "now" taken just before the first reading must not run the clock backwards.
  const sinceFetch = Math.max(0, nowMs - fetchedAt(game));
  return Math.max(0, stored - offset - sinceFetch);
}

/** When the browser received [game]: kept per game object so the countdown runs from the fetch. */
const received = new WeakMap<PracticeGame, number>();
function fetchedAt(game: PracticeGame): number {
  let at = received.get(game);
  if (at === undefined) {
    at = Date.now();
    received.set(game, at);
  }
  return at;
}

/** "14:58" or, under a minute, "0:42.3". */
export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor(total / 1000) % 60;
  if (total < 60_000) return `0:${String(seconds).padStart(2, "0")}.${Math.floor(total / 100) % 10}`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * The position with the other side to move, for naming the opponent's threat on the board (the
 * en passant square no longer applies).
 */
export function opponentToMove(fen: string): string {
  const parts = fen.split(" ");
  parts[1] = parts[1] === "w" ? "b" : "w";
  parts[3] = "-";
  return parts.join(" ");
}

export const END_REASON: Record<string, string> = {
  checkmate: "by checkmate",
  time: "on time",
  resignation: "by resignation",
  stalemate: "by stalemate",
  insufficient_material: "by insufficient material",
  threefold_repetition: "by repetition",
  fivefold_repetition: "by repetition",
  fifty_moves: "by the fifty-move rule",
  seventyfive_moves: "by the seventy-five-move rule",
};

export const RESULT_LABEL = { win: "You won", loss: "You lost", draw: "Draw" } as const;

export const START_LABEL: Record<StartKind, string> = {
  start: "Normal start",
  repertoire: "Your repertoire",
  course: "A course line",
  endgame: "An endgame position",
  game: "A position from your game",
};

/** Links into the Play page with a start chosen. */
export const playFromRepertoire = (moveId: string) => `/play?kind=repertoire&move=${moveId}`;
export const playFromEndgame = (key: string) => `/play?kind=endgame&key=${encodeURIComponent(key)}`;
export const playFromGame = (gameId: string, ply: number) => `/play?kind=game&game=${gameId}&ply=${ply}`;

export const otherColor = (c: PlayColor): PlayColor => (c === "white" ? "black" : "white");

/** Seconds left at which your clock is announced (ADR 0042 §4); politely, never on every tick. */
export const CLOCK_ANNOUNCE_SECONDS = [60, 30, 10];

/** "30 seconds left" when the clock passed a threshold between two readings, else null. */
export function clockAnnouncement(previousMs: number, ms: number): string | null {
  const crossed = CLOCK_ANNOUNCE_SECONDS.filter((s) => previousMs > s * 1000 && ms <= s * 1000);
  if (crossed.length === 0) return null;
  const s = Math.min(...crossed);
  return s === 60 ? "1 minute left" : `${s} seconds left`;
}
