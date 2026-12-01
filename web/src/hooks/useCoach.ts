import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { askCoach, fetchCoachThread } from "@/api/coach";
import { POLLING } from "@/lib/polling";
import type { CoachContext } from "@/types/coach";

export const coachKey = (context: CoachContext) =>
  "puzzleId" in context ? ["coach", "puzzle", context.puzzleId] : ["coach", "game", context.gameId, context.ply];

/**
 * One conversation (ADR 0022). Polls while a question waits for its answer, more slowly in a
 * hidden tab, so the answer is there when the player comes back.
 */
export function useCoachThread(context: CoachContext, enabled = true) {
  return useQuery({
    queryKey: coachKey(context),
    queryFn: () => fetchCoachThread(context),
    enabled,
    refetchInterval: (q) => {
      if (!q.state.data?.pending) return false;
      return typeof document !== "undefined" && document.visibilityState === "hidden"
        ? POLLING.COACH_HIDDEN
        : POLLING.COACH;
    },
    refetchIntervalInBackground: true,
  });
}

/** Ask a question; the returned conversation replaces the cached one and starts the polling. */
export function useAskCoach(context: CoachContext) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (question: string) => askCoach(context, question),
    onSuccess: (thread) => queryClient.setQueryData(coachKey(context), thread),
  });
}
