export interface PuzzleDto {
  id: string;
  fen: string;
  sideToMove: string;
  solutionLength: number;
  themes: string[];
  source: string;
  /** The game the puzzle came from, or null when it has no source mistake. */
  gameId: string | null;
  /** The ply of the source mistake in that game (1-based), or null. */
  ply: number | null;
  /** Bundled puzzles (ADR 0024): the Lichess rating, the source page, and the license. */
  rating?: number | null;
  sourceUrl?: string | null;
  license?: string | null;
}

/** The server judges the attempt from movesTried (ADR 0023). */
export interface AttemptRequest {
  /** UCI, including the promotion piece ("e7e8q"). */
  movesTried: string[];
  timeMs: number | null;
  hintsUsed: number;
  /** Timed drills: the server stores the attempt as failed if timeMs exceeds this. */
  timeLimitMs?: number;
}

export interface AttemptResponse {
  id: string;
  puzzleId: string;
  solved: boolean;
  attemptedAt: string;
  /** The solution, sent once the attempt is recorded. */
  solutionUci: string[];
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
