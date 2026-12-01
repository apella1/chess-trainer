/** Mirrors progress/ProgressDtos.kt (ADR 0026). */
export type Direction = "fewer" | "more" | "no_clear_change" | "not_enough_data" | "not_practised";

export interface RateWindow {
  games: number;
  moves: number;
  mistakes: number;
  /** Mistakes per 100 of the player's moves. */
  ratePerHundred: number;
  /** Passes the evidence gates (games and moves). */
  enough: boolean;
  from: string | null;
  to: string | null;
}

export interface WeaknessProgress {
  type: string;
  practiceStartedAt: string | null;
  attempts: number;
  recentAttempts: number;
  recentSolved: number;
  recent: RateWindow;
  baseline: RateWindow | null;
  since: RateWindow | null;
  direction: Direction;
  persistent: boolean;
  struggling: boolean;
}

export interface Gates {
  minGames: number;
  minMoves: number;
  windowGames: number;
  recentGames: number;
  minPractice: number;
  strugglingAccuracy: number;
  zThreshold: number;
}

export interface ProgressReport {
  username: string;
  classifierVersion: string | null;
  includedGames: number;
  excludedGames: number;
  gates: Gates;
  weaknesses: WeaknessProgress[];
  priorityTypes: string[];
  focusOrder: string[];
}

export interface EvidenceGame {
  gameId: string;
  ply: number | null;
  playedAt: string | null;
  player: string;
  opponent: string | null;
}

export interface Evidence {
  reason: "persistent" | "struggling" | "recent_mistakes" | "opening_games";
  count: number;
  windowGames: number;
  attempts: number | null;
  solved: number | null;
  baselineRate: number | null;
  sinceRate: number | null;
  games: EvidenceGame[];
}

export interface Recommendation {
  kind: "session" | "theme" | "course" | "master_game" | "followed_position";
  type: string | null;
  themeId: string | null;
  themeTitle: string | null;
  courseId: string | null;
  courseTitle: string | null;
  gameId: string | null;
  gameTitle: string | null;
  followedUsername: string | null;
  evidence: Evidence;
}

export interface Recommendations {
  username: string;
  recommendations: Recommendation[];
}
