import { Chess } from "chess.js";
import type { RepertoireMove, LineSource, RepertoireColor } from "@/types/repertoire";

/** The initial position's key (placement, side, castling, en passant), as the API keys positions. */
export const START_KEY = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";

export const positionKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

/** Moves by the position they are played in: a move's children are `children.get(move.afterKey)`. */
export function childrenByPosition(moves: RepertoireMove[]): Map<string, RepertoireMove[]> {
  const map = new Map<string, RepertoireMove[]>();
  for (const m of moves) {
    const list = map.get(m.positionKey) ?? [];
    list.push(m);
    map.set(m.positionKey, list);
  }
  return map;
}

/** The position after playing UCI [path] from the initial position, or null if a move is illegal. */
export function fenAfter(path: string[]): string | null {
  const chess = new Chess();
  try {
    for (const uci of path) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  return chess.fen();
}

/** SAN of UCI [path] from the initial position (stops at the first illegal move). */
export function pathSan(path: string[]): string[] {
  const chess = new Chess();
  const out: string[] = [];
  for (const uci of path) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** "1. e4 e5 2. Nf3" from SAN moves starting at White's first move. */
export function movetext(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(" ");
}

export const SOURCE_LABEL: Record<LineSource, string> = {
  course: "course",
  explorer: "explorer",
  game: "your game",
  deviation: "from a deviation",
  manual: "added on the board",
};

export const COLOR_LABEL: Record<RepertoireColor, string> = { white: "White", black: "Black" };

export const REPERTOIRE_TABS = [
  { id: "tree", label: "Repertoire" },
  { id: "drill", label: "Drill" },
  { id: "deviations", label: "Deviations" },
] as const;
export type RepertoireTab = (typeof REPERTOIRE_TABS)[number]["id"];

/** Plies a repertoire line can reach from a game (the opening, as `CLOCK_OPENING_PLIES` in the API). */
export const OPENING_PLIES = 24;

/** The repertoire page adding a line from a game (`game`) or an explorer mistake's game (`explorer`). */
export const addFromGameLink = (source: "game" | "explorer", color: RepertoireColor, gameId: string, ply: number) =>
  `/repertoire?color=${color}&add=${source}&game=${gameId}&ply=${ply}`;
