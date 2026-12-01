/** Mirrors coach/CoachDtos.kt (ADR 0022). */
export type CoachQuestionState = "QUEUED" | "WRITING" | "ANSWERED" | "FLAGGED" | "FAILED";

export interface CoachMessage {
  id: string;
  /** "user" is a question; "coach" is an answer. */
  role: "user" | "coach";
  body: string;
  createdAt: string;
  /** Questions only. */
  status: CoachQuestionState | null;
  /** Questions only, while queued or being written. */
  estimateSeconds: number | null;
  /** Answers only: "ok", or "flagged" when it failed the fact check. */
  validationStatus: "ok" | "flagged" | null;
}

export interface CoachThread {
  id: string | null;
  gameId: string | null;
  ply: number | null;
  puzzleId: string | null;
  messages: CoachMessage[];
  /** True while the last question waits for its answer. */
  pending: boolean;
}

/** What a conversation is about: a move in a game, or a puzzle. */
export type CoachContext = { gameId: string; ply: number } | { puzzleId: string };
