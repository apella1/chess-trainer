import type { GameSummary } from "@/types/games";

/** Mirrors the Spring DTOs of ADR 0036 (selfreview/SelfReviewDtos.kt). */

export type TurningPointKind = "swing" | "decisive" | "missed_win";

export interface TurningPoint {
  ply: number;
  color: string;
  san: string;
  kinds: TurningPointKind[];
  winPctLoss: number;
  /** The player's own win percentage before and after this ply. */
  playerWinPctBefore: number;
  playerWinPctAfter: number;
  ownMove: boolean;
}

export interface TurningPoints {
  runId: string;
  version: string;
  points: TurningPoint[];
}

export interface SelfReviewMark {
  ply: number;
  proposedUci?: string | null;
}

export interface ScoredTurningPoint {
  point: TurningPoint;
  found: boolean;
  foundBy: number | null;
}

export type Verdict = "best" | "good" | "inaccuracy" | "mistake" | "blunder" | "unchecked";

export interface ProposalVerdict {
  uci: string;
  verdict: Verdict;
  loss: number | null;
  /** For an unchecked move: it loses at least this much, when the stored lines say so. */
  atLeastLoss: number | null;
  bestUci: string | null;
}

export interface MarkResult {
  ply: number;
  san: string;
  color: string;
  ownMove: boolean;
  turningPointPly: number | null;
  playedClassification: string | null;
  playedLoss: number | null;
  bestUci: string | null;
  proposal: ProposalVerdict | null;
}

export interface SelfReview {
  id: string;
  gameId: string;
  runId: string | null;
  turningPointsVersion: string;
  createdAt: string;
  found: number;
  total: number;
  turningPoints: ScoredTurningPoint[];
  marks: MarkResult[];
  /** The game was re-analyzed since: a new self-review can be made. */
  stale: boolean;
}

export interface SelfReviewState {
  canReview: boolean;
  reason: string | null;
  attempt: SelfReview | null;
}

export interface Drill {
  puzzleId: string;
  created: boolean;
  solutionUci: string;
  clearBest: boolean;
  gapToSecond: number | null;
  themes: string[];
}

export interface ReviewQueueItem {
  game: GameSummary;
  turningPoints: number;
}
