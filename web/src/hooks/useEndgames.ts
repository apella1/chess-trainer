import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAttempt, fetchConversions, fetchEndgames, playMove, resignAttempt, startAttempt } from "@/api/endgames";
import { GOAL_KEY, PLAN_KEY } from "@/hooks/usePlan";
import type { Attempt } from "@/types/endgames";

export const ENDGAMES_KEY = ["endgames"] as const;
export const CONVERSIONS_KEY = ["endgames", "conversions"] as const;
export const attemptKey = (id: string) => ["endgames", "attempt", id] as const;

export const useEndgames = () => useQuery({ queryKey: ENDGAMES_KEY, queryFn: fetchEndgames });

export const useConversions = () => useQuery({ queryKey: CONVERSIONS_KEY, queryFn: fetchConversions });

export const useAttempt = (id: string | null) =>
  useQuery({ queryKey: attemptKey(id ?? ""), queryFn: () => fetchAttempt(id!), enabled: !!id });

/** Store the attempt; once it has ended, refresh progress, the plan and the skill bars. */
function useAttemptResult() {
  const queryClient = useQueryClient();
  return (attempt: Attempt) => {
    queryClient.setQueryData(attemptKey(attempt.id), attempt);
    if (attempt.status !== "playing") {
      queryClient.invalidateQueries({ queryKey: ENDGAMES_KEY });
      queryClient.invalidateQueries({ queryKey: PLAN_KEY });
      queryClient.invalidateQueries({ queryKey: GOAL_KEY });
    }
  };
}

export function useStartAttempt() {
  const onResult = useAttemptResult();
  return useMutation({ mutationFn: startAttempt, onSuccess: onResult });
}

export function usePlayMove(id: string) {
  const onResult = useAttemptResult();
  return useMutation({ mutationFn: (uci: string) => playMove(id, uci), onSuccess: onResult });
}

export function useResign(id: string) {
  const onResult = useAttemptResult();
  return useMutation({ mutationFn: () => resignAttempt(id), onSuccess: onResult });
}
