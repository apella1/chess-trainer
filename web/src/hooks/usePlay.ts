import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { answerThreat, fetchPracticeGame, fetchPracticeOverview, playPracticeMove, resignPractice, startPractice } from "@/api/play";
import { POLLING } from "@/lib/polling";
import type { PracticeGame, StartPractice } from "@/types/play";

export const PLAY_KEY = ["practice"] as const;
export const practiceGameKey = (id: string) => [...PLAY_KEY, "game", id] as const;

export const usePracticeOverview = () => useQuery({ queryKey: [...PLAY_KEY, "overview"], queryFn: fetchPracticeOverview });

/** A finished game is polled until its analysis is done, so the review links open an analyzed game. */
export const usePracticeGame = (id: string | null) =>
  useQuery({
    queryKey: practiceGameKey(id ?? ""),
    queryFn: () => fetchPracticeGame(id!),
    enabled: id != null,
    refetchInterval: (q) => {
      const g = q.state.data;
      return g && g.status === "finished" && g.analysisStatus !== "done" ? POLLING.PRACTICE_ANALYSIS : false;
    },
  });

/** Every change of the game replaces it in the cache; the overview refreshes when it ends. */
function useGameUpdate() {
  const queryClient = useQueryClient();
  return (game: PracticeGame) => {
    queryClient.setQueryData(practiceGameKey(game.id), game);
    if (game.status !== "playing") queryClient.invalidateQueries({ queryKey: [...PLAY_KEY, "overview"] });
  };
}

export function useStartPractice() {
  const update = useGameUpdate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (start: StartPractice) => startPractice(start),
    onSuccess: (game) => {
      update(game);
      queryClient.invalidateQueries({ queryKey: [...PLAY_KEY, "overview"] });
    },
  });
}

export function usePracticeMove(id: string) {
  const update = useGameUpdate();
  return useMutation({ mutationFn: (uci: string) => playPracticeMove(id, uci), onSuccess: update });
}

export function useAnswerThreat(id: string) {
  const update = useGameUpdate();
  return useMutation({ mutationFn: (uci: string | null) => answerThreat(id, uci), onSuccess: (a) => update(a.game) });
}

export function useResignPractice(id: string) {
  const update = useGameUpdate();
  return useMutation({ mutationFn: () => resignPractice(id), onSuccess: update });
}
