import { Chess } from "chess.js";
import type { Mastery, TrainingLevel } from "@/types/training";

/** One move of a course line: SAN, its mark ("?" mistake, "?!" inaccuracy), and the position after it. */
export interface LineMove {
  san: string;
  mark: "" | "?" | "??" | "?!";
  fen: string;
  ply: number;
}

const MOVE_NUMBER = /^\d+\.(?:\.\.)?/;

/** Replay movetext ("1.e4 e5 2.Nf3?!") from the start position. Stops at the first illegal move. */
export function parseLine(movetext: string): { start: string; moves: LineMove[] } {
  const chess = new Chess();
  const start = chess.fen();
  const moves: LineMove[] = [];
  for (const token of movetext.split(/\s+/)) {
    const raw = token.replace(MOVE_NUMBER, "");
    if (!raw) continue;
    const san = raw.replace(/[?!]+$/, "");
    const mark = raw.slice(san.length) as LineMove["mark"];
    try {
      chess.move(san);
    } catch {
      break;
    }
    moves.push({ san, mark, fen: chess.fen(), ply: moves.length + 1 });
  }
  return { start, moves };
}

export const LEVEL_LABEL: Record<TrainingLevel, string> = {
  beginner: "Beginner",
  club: "Club",
  intermediate: "Intermediate",
};

export const MASTERY_LABEL: Record<Mastery, { label: string; className: string }> = {
  new: { label: "New", className: "bg-muted text-muted-foreground" },
  learning: { label: "Learning", className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300" },
  mastered: { label: "Mastered", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
};

export type TrainingTab = "openings" | "themes" | "endgames" | "master";
export const TRAINING_TABS: { id: TrainingTab; label: string }[] = [
  { id: "openings", label: "Openings" },
  { id: "themes", label: "Themes" },
  { id: "endgames", label: "Endgames" },
  { id: "master", label: "Master games" },
];
