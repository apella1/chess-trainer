import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchReviewRequests, markReviewRequestSeen, regenerateReview, requestReview } from "@/api/reviews";
import { POLLING } from "@/lib/polling";
import { isOpen } from "@/lib/reviewRequests";
import type { ReviewRequest } from "@/types/reviews";

export const REVIEW_REQUESTS_KEY = ["review-requests"] as const;

/**
 * The account's review requests (ADR 0020), shared by the header and the review panel. Polls only
 * while one is open, and keeps polling (more slowly) in a hidden tab so the notification arrives
 * after the player leaves. When a request finishes, that game's review is refetched.
 */
export function useReviewRequests() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: REVIEW_REQUESTS_KEY,
    queryFn: fetchReviewRequests,
    refetchInterval: (q) => {
      if (!q.state.data?.some(isOpen)) return false;
      return typeof document !== "undefined" && document.visibilityState === "hidden"
        ? POLLING.REVIEW_REQUESTS_HIDDEN
        : POLLING.REVIEW_REQUESTS;
    },
    refetchIntervalInBackground: true,
  });

  const wasOpen = useRef(new Set<string>());
  useEffect(() => {
    const now = new Set<string>();
    for (const r of query.data ?? []) {
      if (isOpen(r)) now.add(r.id);
      else if (wasOpen.current.has(r.id)) queryClient.invalidateQueries({ queryKey: ["review", r.gameId] });
    }
    wasOpen.current = now;
  }, [query.data, queryClient]);

  return query;
}

/** The newest request for one game, if the account has one listed. */
export function useGameReviewRequest(gameId: string): ReviewRequest | undefined {
  return useReviewRequests().data?.find((r) => r.gameId === gameId);
}

/** Ask for a game's review (or a new one); the request list refreshes and starts polling. */
export function useRequestReview(gameId: string, regenerate = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["review-request", gameId, regenerate],
    mutationFn: () => (regenerate ? regenerateReview(gameId) : requestReview(gameId)),
    onSuccess: (res) => {
      if (res.status === "EXISTS") queryClient.invalidateQueries({ queryKey: ["review", gameId] });
      queryClient.invalidateQueries({ queryKey: REVIEW_REQUESTS_KEY });
    },
  });
}

/** Mark a finished request seen (opened or dismissed). */
export function useMarkRequestSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markReviewRequestSeen,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REVIEW_REQUESTS_KEY }),
  });
}
