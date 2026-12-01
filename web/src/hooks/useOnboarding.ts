import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { completeOnboarding, fetchOnboarding } from "@/api/onboarding";
import { ME_QUERY_KEY } from "@/hooks/usePlayer";
import { POLLING } from "@/lib/polling";
import type { Me } from "@/types/auth";
import type { Onboarding } from "@/types/onboarding";

export const ONBOARDING_KEY = ["onboarding"] as const;

/** Still worth polling: games are being fetched or analyzed, or the first puzzle is on its way. */
export function onboardingInProgress(o: Onboarding | undefined): boolean {
  if (!o) return false;
  return o.stage === "SYNCING" || o.stage === "ANALYZING" || (o.stage === "READY" && o.game?.hasPuzzle === false);
}

/** The welcome wizard's progress (ADR 0021), polled while there is something to wait for. */
export function useOnboarding() {
  return useQuery({
    queryKey: ONBOARDING_KEY,
    queryFn: fetchOnboarding,
    refetchInterval: (q) => (onboardingInProgress(q.state.data) ? POLLING.ONBOARDING : false),
  });
}

/** Finish or skip the wizard. The account is marked onboarded before anything navigates on. */
export function useCompleteOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: completeOnboarding,
    onSuccess: () => {
      queryClient.setQueryData<Me | null>(ME_QUERY_KEY, (me) => (me ? { ...me, onboarded: true } : me));
      queryClient.invalidateQueries({ queryKey: ONBOARDING_KEY });
    },
  });
}
