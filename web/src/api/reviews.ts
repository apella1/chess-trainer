import { apiFetch, ensureOk, sendJson } from "@/api/http";
import type { ReviewDto, ReviewRequest, ReviewRequestResponse } from "@/types/reviews";

export async function fetchReview(gameId: string): Promise<ReviewDto | null> {
  const res = await ensureOk(await apiFetch(`/api/games/${gameId}/review`), "Failed to fetch review");
  if (res.status === 204) return null;
  return res.json() as Promise<ReviewDto>;
}

/** Ask for the game's review (ADR 0014, 0020). Idempotent: repeats return the same open request. */
export const requestReview = (gameId: string) =>
  sendJson<ReviewRequestResponse>(`/api/games/${gameId}/review`, "POST", undefined, "Failed to request review");

/** Ask for a new review even if one exists. */
export const regenerateReview = (gameId: string) =>
  sendJson<ReviewRequestResponse>(`/api/games/${gameId}/review/regenerate`, "POST", undefined, "Failed to enqueue review");

/** The account's open review requests and unseen finished ones, newest first (ADR 0020). */
export async function fetchReviewRequests(): Promise<ReviewRequest[]> {
  const res = await ensureOk(await apiFetch("/api/review-requests"), "Failed to fetch review requests");
  return res.json() as Promise<ReviewRequest[]>;
}

/** The player opened or dismissed a finished request. */
export async function markReviewRequestSeen(id: string): Promise<void> {
  await ensureOk(await apiFetch(`/api/review-requests/${id}/seen`, { method: "POST" }), "Failed to update notification");
}
