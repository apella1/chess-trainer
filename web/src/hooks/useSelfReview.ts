import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createDrill, fetchReviewQueue, fetchSelfReview, submitSelfReview } from "@/api/selfReview";
import { GOAL_KEY, PLAN_KEY } from "@/hooks/usePlan";
import type { SelfReviewMark } from "@/types/selfReview";

export const selfReviewKey = (gameId: string) => ["self-review", gameId] as const;
export const REVIEW_QUEUE_KEY = ["review-queue"] as const;

export const useSelfReview = (gameId: string, enabled = true) =>
  useQuery({ queryKey: selfReviewKey(gameId), queryFn: () => fetchSelfReview(gameId), enabled: enabled && !!gameId });

export function useSubmitSelfReview(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (marks: SelfReviewMark[]) => submitSelfReview(gameId, marks),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: selfReviewKey(gameId) });
      queryClient.invalidateQueries({ queryKey: REVIEW_QUEUE_KEY });
      // The plan's game-review item and the review skill bar count self-reviews.
      queryClient.invalidateQueries({ queryKey: PLAN_KEY });
      queryClient.invalidateQueries({ queryKey: GOAL_KEY });
    },
  });
}

export function useCreateDrill(gameId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ply: number) => createDrill(gameId, ply),
    // A new puzzle is due now: today's plan counts due reviews.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PLAN_KEY }),
  });
}

export const useReviewQueue = (page: number, size = 20) =>
  useQuery({ queryKey: [...REVIEW_QUEUE_KEY, page, size], queryFn: () => fetchReviewQueue(page, size) });
