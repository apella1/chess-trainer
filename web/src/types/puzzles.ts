import type { RatingChange } from "@/types/tactics";

export interface PuzzleDto {
  id: string;
  fen: string;
  sideToMove: string;
  solutionLength: number;
  themes: string[];
  source: string;
  /** The game the puzzle came from (its source mistake's, or a player-made puzzle's), else null. */
  gameId: string | null;
  /** The ply of the source mistake in that game (1-based), or null. */
  ply: number | null;
  /** Bundled puzzles (ADR 0024): the Lichess rating, the source page, and the license. */
  rating?: number | null;
  sourceUrl?: string | null;
  license?: string | null;
  /** The puzzle's tactics rating (ADR 0034); null for course positions. */
  tacticsRating?: number | null;
  /** "generated", or "player" for a puzzle made with Drill this (ADR 0036). */
  origin?: "generated" | "player";
}

/** The server judges the attempt from movesTried (ADR 0023). */
export interface AttemptRequest {
  /** UCI, including the promotion piece ("e7e8q"). */
  movesTried: string[];
  timeMs: number | null;
  hintsUsed: number;
  /** Timed drills: the server stores the attempt as failed if timeMs exceeds this. */
  timeLimitMs?: number;
  /** "line": calculation mode, movesTried is the whole line with the replies (ADR 0034). */
  mode?: "move" | "line";
}

export interface AttemptResponse {
  id: string;
  puzzleId: string;
  solved: boolean;
  attemptedAt: string;
  /** The solution, sent once the attempt is recorded. */
  solutionUci: string[];
  mode?: "move" | "line";
  /** Calculation mode: "correct", "first_move", or "wrong". */
  lineResult?: "correct" | "first_move" | "wrong" | null;
  /** Calculation mode: the first ply (0-based) where the line differs. */
  differsAt?: number | null;
  /** How the attempt moved the tactics rating; null when it was not rated. */
  rating?: RatingChange | null;
}

/** The square of the piece to move (ADR 0023). */
export interface PuzzleHintDto {
  puzzleId: string;
  square: string;
}

export interface PuzzleSolutionDto {
  puzzleId: string;
  solutionUci: string[];
}
