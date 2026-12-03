/** Mirrors tactics/TacticsDtos.kt (ADR 0034). */

/** How a rated attempt moved the tactics rating. */
export interface RatingChange {
  mode: "move" | "line";
  motif: string;
  /** Overall rating in this mode, before and after. */
  before: number;
  after: number;
  motifRating: number;
  provisional: boolean;
  puzzleRating: number;
}

export interface TacticsRatingRow {
  mode: "move" | "line";
  /** A mistake type or theme id, or "*" for the overall rating. */
  motif: string;
  rating: number;
  rd: number;
  attempts: number;
  provisional: boolean;
}

export interface TacticsHistoryPoint {
  mode: "move" | "line";
  motif: string;
  rating: number;
  solved: boolean;
  at: string;
}

export interface TacticsRating {
  systemVersion: string;
  minAttempts: number;
  ratings: TacticsRatingRow[];
  /** Oldest first. */
  history: TacticsHistoryPoint[];
}
