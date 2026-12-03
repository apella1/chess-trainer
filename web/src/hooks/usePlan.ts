import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clearGoal, fetchGoal, fetchPlan, markClosureSeen, setDailyMinutes, setGoal } from "@/api/plan";
import type { GoalRequest } from "@/types/plan";

export const PLAN_KEY = ["plan"] as const;
export const GOAL_KEY = ["goal"] as const;

/** Today's plan; refetched on focus so items done elsewhere show as done. */
export const usePlan = () => useQuery({ queryKey: PLAN_KEY, queryFn: fetchPlan });

export const useGoal = () => useQuery({ queryKey: GOAL_KEY, queryFn: fetchGoal });

export function useSetDailyMinutes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setDailyMinutes,
    onSuccess: (plan) => queryClient.setQueryData(PLAN_KEY, plan),
  });
}

export function useMarkClosureSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markClosureSeen,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PLAN_KEY }),
  });
}

export function useSetGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (goal: GoalRequest) => setGoal(goal),
    onSuccess: (goal) => {
      queryClient.setQueryData(GOAL_KEY, goal);
      // The plan's opening weight follows the goal's time class rating.
      queryClient.invalidateQueries({ queryKey: PLAN_KEY });
    },
  });
}

export function useClearGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clearGoal,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: GOAL_KEY }),
  });
}
