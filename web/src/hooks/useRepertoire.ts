import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { answerDrill, fetchDeviations, fetchDrill, fetchRepertoire, makeDue, previewLine, removeMove, saveLine } from "@/api/repertoire";
import { PLAN_KEY } from "@/hooks/usePlan";
import type { LineRequest, RepertoireColor } from "@/types/repertoire";

export const REPERTOIRE_KEY = ["repertoire"] as const;
export const repertoireKey = (color: RepertoireColor) => [...REPERTOIRE_KEY, "tree", color] as const;
export const drillKey = (color?: RepertoireColor) => [...REPERTOIRE_KEY, "drill", color ?? "all"] as const;
export const deviationsKey = (color: RepertoireColor) => [...REPERTOIRE_KEY, "deviations", color] as const;

export const useRepertoire = (color: RepertoireColor) => useQuery({ queryKey: repertoireKey(color), queryFn: () => fetchRepertoire(color) });

export const useDrill = (color?: RepertoireColor) => useQuery({ queryKey: drillKey(color), queryFn: () => fetchDrill(color) });

export const useDeviations = (color: RepertoireColor) => useQuery({ queryKey: deviationsKey(color), queryFn: () => fetchDeviations(color) });

/** Changes to the tree change the drill, the deviations and the plan's openings item. */
function useInvalidateAll() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: REPERTOIRE_KEY });
    queryClient.invalidateQueries({ queryKey: PLAN_KEY });
  };
}

export const usePreviewLine = () => useMutation({ mutationFn: (line: LineRequest) => previewLine(line) });

export function useSaveLine() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (line: LineRequest) => saveLine(line), onSuccess: invalidate });
}

export function useRemoveMove() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => removeMove(id), onSuccess: invalidate });
}

/** Answers are not invalidated one by one: the runner keeps its batch and refreshes at the end. */
export function useAnswerDrill() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: answerDrill, onSuccess: () => queryClient.invalidateQueries({ queryKey: PLAN_KEY }) });
}

export function useMakeDue() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: makeDue, onSuccess: invalidate });
}
