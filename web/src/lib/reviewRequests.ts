import type { ReviewRequest, ReviewRequestState } from "@/types/reviews";

/** Statuses that are still waiting on the worker. */
export const OPEN_STATES: ReviewRequestState[] = ["QUEUED", "WRITING"];

export const isOpen = (r: ReviewRequest) => OPEN_STATES.includes(r.status);
export const isFinished = (r: ReviewRequest) => !isOpen(r);

/** "about 2 minutes" / "under a minute": estimates are approximate, so round generously. */
export function formatEstimate(seconds: number | null): string {
  if (seconds == null) return "";
  if (seconds < 60) return "under a minute";
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "about a minute" : `about ${minutes} minutes`;
}

/** One line describing where a request stands, for the review panel and the header. */
export function describeRequest(r: ReviewRequest): string {
  switch (r.status) {
    case "QUEUED": {
      const ahead = r.queuePosition ?? 0;
      return `Queued: ${formatEstimate(r.estimateSeconds)}${ahead > 0 ? `, ${ahead} ahead of you` : ""}`;
    }
    case "WRITING":
      return `Writing your review: ${formatEstimate(r.estimateSeconds)} left`;
    case "READY":
      return "Review ready";
    case "FLAGGED":
      return "Review ready (flagged by the fact check)";
    case "FAILED":
      return "The review could not be written";
  }
}
