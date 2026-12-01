import type { PuzzleDto } from "@/types/puzzles";

export interface BoxCount {
  box: number;
  count: number;
}

/** Difficulty calibration (ADR 0015); null fields mean "not calibrating yet". */
export interface Calibration {
  recentAttempts: number;
  /** Success rate over the recent window, 0–1. */
  recentSuccessRate: number | null;
  /** Mean effective difficulty of the recently attempted puzzles, 0–1. */
  level: number | null;
  /** Difficulty new puzzles are ordered toward, 0–1. */
  targetDifficulty: number | null;
}

export interface DailyQueueResponse {
  username: string;
  puzzleIds: string[];
  /** Same puzzles as puzzleIds, in the same order (due reviews first). */
  puzzles: PuzzleDto[];
  dueReviews: number;
  newPuzzles: number;
  /** Mistake types the queue was limited to; empty when unfocused. */
  focusTypes: string[];
  /** Source-mistake tag the queue was limited to (e.g. "time_pressure"), or null. */
  tag: string | null;
  /** Game the queue was limited to ("train this game's mistakes"), or null. */
  gameId: string | null;
  /** Attempted puzzles in each Leitner box 1–5 (always five entries). */
  boxes: BoxCount[];
  /** Consecutive UTC days, ending today or yesterday, with a recorded session. */
  streakDays: number;
  /** Calibration that ordered the new puzzles. */
  calibration: Calibration;
  /** Types that got extra new puzzles because they persist in games or are hard in puzzles (ADR 0026). */
  priorityTypes?: string[];
}

export interface RecordSessionRequest {
  puzzlesTotal: number;
  puzzlesSolved: number;
  focusTypes: string[];
  durationMs: number | null;
}

export interface PracticeSessionDto {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  puzzlesTotal: number;
  puzzlesSolved: number;
  focusTypes: string[];
  durationMs: number | null;
  successRate: number | null;
}
