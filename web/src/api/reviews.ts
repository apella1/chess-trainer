import type { ReviewDto, ReviewRequestResponse } from "@/types/reviews";

export async function fetchReview(gameId: string): Promise<ReviewDto | null> {
  const res = await fetch(`/api/games/${gameId}/review`);
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`Failed to fetch review: ${res.status}`);
  return res.json() as Promise<ReviewDto>;
}

/** Ask for the game's review on demand (ADR 0014). Idempotent: repeats queue nothing more. */
export async function requestReview(gameId: string): Promise<ReviewRequestResponse> {
  const res = await fetch(`/api/games/${gameId}/review`, { method: "POST" });
  if (!res.ok) throw new Error(`Failed to request review: ${res.status}`);
  return res.json() as Promise<ReviewRequestResponse>;
}

/** Ask for a new review even if one exists. */
export async function regenerateReview(gameId: string): Promise<ReviewRequestResponse> {
  const res = await fetch(`/api/games/${gameId}/review/regenerate`, { method: "POST" });
  if (!res.ok) throw new Error(`Failed to enqueue review: ${res.status}`);
  return res.json() as Promise<ReviewRequestResponse>;
}
