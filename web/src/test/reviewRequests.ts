import type { ReviewRequest } from "@/types/reviews";

/** A review request as the API returns it; override what a test cares about. */
export function reviewRequest(over: Partial<ReviewRequest> = {}): ReviewRequest {
  return {
    id: "rq-1",
    gameId: "g-1",
    opponent: "bob",
    playedAt: "2026-11-30T10:00:00Z",
    status: "QUEUED",
    regenerate: false,
    createdAt: "2026-11-30T12:00:00Z",
    finishedAt: null,
    queuePosition: 1,
    estimateSeconds: 130,
    ...over,
  };
}
