import { TYPE_LABELS, typeLabel } from "@/lib/mistakeTypes";
import type { TacticsRating, TacticsRatingRow } from "@/types/tactics";

/** Mirrors tactics.CALCULATION_MIN_PLIES: calculation mode needs a move, a reply, and another move. */
export const CALCULATION_MIN_PLIES = 3;

export const OVERALL_MOTIF = "*";

/** The overall rating row of a mode, or undefined before any rated attempt. */
export const overall = (r: TacticsRating | undefined, mode: "move" | "line"): TacticsRatingRow | undefined =>
  r?.ratings.find((row) => row.mode === mode && row.motif === OVERALL_MOTIF);

/** "1534" or "1534?" while provisional, as Lichess shows it. */
export const ratingText = (row: { rating: number; provisional: boolean }) => `${row.rating}${row.provisional ? "?" : ""}`;

/** A motif is a mistake type (hanging_piece) or a theme id (discovered-attack). */
export function motifLabel(motif: string): string {
  if (motif === OVERALL_MOTIF) return "All puzzles";
  const label = typeLabel(motif.replace(/-/g, "_"));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Line-mode results in words. */
export const LINE_RESULT_TEXT: Record<string, string> = {
  correct: "You calculated the whole line.",
  first_move: "Right first move, but the line went wrong later.",
  wrong: "The first move was not the one.",
};

/** Where to practise a motif: a focused session for a mistake type, else its Lichess theme. */
export const motifPractice = (motif: string) =>
  motif in TYPE_LABELS ? `/sessions?focus=${motif}` : `/training/themes/${motif}`;
