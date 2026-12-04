import { getJson, sendJson } from "@/api/http";
import type { PagedResponse } from "@/types/common";
import type { Drill, ReviewQueueItem, SelfReview, SelfReviewMark, SelfReviewState } from "@/types/selfReview";

/** Your self-review of a game (ADR 0036); never carries turning points before you submit. */
export const fetchSelfReview = (gameId: string) =>
  getJson<SelfReviewState>(`/api/games/${gameId}/self-review`, "Failed to load your review");

export const submitSelfReview = (gameId: string, marks: SelfReviewMark[]) =>
  sendJson<SelfReview>(`/api/games/${gameId}/self-review`, "POST", { marks }, "Failed to submit your review");

/** Drill this: the position before your move at [ply] becomes your own scheduled puzzle. */
export const createDrill = (gameId: string, ply: number) =>
  sendJson<Drill>(`/api/games/${gameId}/drills`, "POST", { ply }, "Failed to make the drill");

export const fetchReviewQueue = (page = 0, size = 20) =>
  getJson<PagedResponse<ReviewQueueItem>>(`/api/review-queue?page=${page}&size=${size}`, "Failed to load games to review");
