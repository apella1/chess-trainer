import type { PuzzleDto } from "@/types/puzzles";

export interface BoxCount {
  box: number;
  count: number;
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
  /** Attempted puzzles in each Leitner box 1–5 (always five entries). */
  boxes: BoxCount[];
  /** Consecutive UTC days, ending today or yesterday, with a recorded session. */
  streakDays: number;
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
