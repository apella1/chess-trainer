export interface KeyMoment {
  ply: number;
  san: string;
  what_happened: string;
  better_move: string;
  lesson: string;
}

export interface ReviewJson {
  summary: string;
  result_explanation: string;
  key_moments: KeyMoment[];
  strengths: string[];
  habit_to_fix: string;
  practice_suggestion: string;
}

export interface ReviewDto {
  id: string;
  gameId: string;
  model: string;
  promptVersion: string;
  reviewText: string | null;
  reviewJson: ReviewJson | null;
  validationStatus: "ok" | "flagged";
  createdAt: string;
}

/** Mirrors ReviewRequestState: derived from the job and the review (ADR 0020). */
export type ReviewRequestState = "QUEUED" | "WRITING" | "READY" | "FLAGGED" | "FAILED";

/** Mirrors ReviewRequestDto (GET /api/review-requests, and the request POSTs). */
export interface ReviewRequest {
  id: string;
  gameId: string;
  opponent: string | null;
  playedAt: string | null;
  status: ReviewRequestState;
  regenerate: boolean;
  createdAt: string;
  finishedAt: string | null;
  /** Jobs ahead (queued) or 0 (writing); null once finished. */
  queuePosition: number | null;
  /** Approximate seconds until ready; null once finished. */
  estimateSeconds: number | null;
}

/** Mirrors ReviewRequestResponse (POST /api/games/{gameId}/review and /regenerate). */
export interface ReviewRequestResponse {
  status: "EXISTS" | "QUEUED" | "PENDING";
  /** Null when the review already exists (EXISTS). */
  request: ReviewRequest | null;
}
