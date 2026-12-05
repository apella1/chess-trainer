import type { TurningPoints } from "@/types/selfReview";

export interface GameSummary {
  id: string;
  playedAt: string | null;
  timeClass: string | null;
  timeControl: string | null;
  userColor: string | null;
  result: string | null;
  userRating: number | null;
  oppRating: number | null;
  oppUsername: string | null;
  eco: string | null;
  openingName: string | null;
  analysisStatus: string;
  /** "chesscom", "lichess" (ADR 0028), "pgn_upload", or "library". */
  source: string;
}

export interface MoveWithEval {
  ply: number;
  color: string;
  san: string;
  fenAfter: string;
  classification: string | null;
  winPctBefore: number | null;
  winPctAfter: number | null;
  winPctLoss: number | null;
  bestUci: string | null;
  /** The engine's best line from the position before this move, in UCI (ADR 0022). */
  pvUci: string[];
  isMistake: boolean;
}

export interface GameDetail extends GameSummary {
  termination: string | null;
  pgn: string;
  moves: MoveWithEval[];
  /** Set for a master game of the training library (ADR 0024); absent or null for a player's game. */
  master?: MasterGameInfo | null;
  /** Engine-derived turning points of the current run (ADR 0036); null when not analyzed. */
  turningPoints?: TurningPoints | null;
  /** A practice game against the engine (ADR 0039), kept out of rated statistics. */
  practice?: boolean;
}

export interface MasterGameInfo {
  white: string;
  black: string;
  event: string | null;
  year: string | null;
  result: string | null;
  theme: string | null;
  sourceUrl: string | null;
  license: string | null;
}

export interface PagedGames {
  content: GameSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface GameUploadResponse {
  imported: number;
  skipped: number;
  message: string;
}

export interface GamesFilters {
  result?: string;
  color?: string;
  timeClass?: string;
  page?: number;
  size?: number;
}
