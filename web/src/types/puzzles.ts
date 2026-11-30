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
}

export interface AttemptRequest {
  solved: boolean;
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
}

export interface PuzzleSolutionDto {
  puzzleId: string;
  solutionUci: string[];
}
