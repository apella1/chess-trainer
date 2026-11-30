import { apiFetch, ensureOk, sendJson } from "@/api/http";
import type { ReviewDto, ReviewRequestResponse } from "@/types/reviews";

export async function fetchReview(gameId: string): Promise<ReviewDto | null> {
  const res = await ensureOk(await apiFetch(`/api/games/${gameId}/review`), "Failed to fetch review");
  if (res.status === 204) return null;
  return res.json() as Promise<ReviewDto>;
}

/** Ask for the game's review on demand (ADR 0014). Idempotent: repeats queue nothing more. */
export const requestReview = (gameId: string) =>
  sendJson<ReviewRequestResponse>(`/api/games/${gameId}/review`, "POST", undefined, "Failed to request review");

/** Ask for a new review even if one exists. */
export const regenerateReview = (gameId: string) =>
  sendJson<ReviewRequestResponse>(`/api/games/${gameId}/review/regenerate`, "POST", undefined, "Failed to enqueue review");
