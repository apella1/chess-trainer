import { getJson, withPlayer } from "@/api/http";
import type { TrendsResponse, WeaknessesResponse } from "@/types/stats";

export function fetchWeaknesses(player: string | undefined, phase?: string): Promise<WeaknessesResponse> {
  const params = withPlayer(player);
  if (phase && phase !== "all") params.set("phase", phase);
  return getJson<WeaknessesResponse>(`/api/stats/weaknesses?${params}`, "Failed to fetch weaknesses");
}

export const fetchTrends = (player: string | undefined, periods: number = 6) =>
  getJson<TrendsResponse>(`/api/stats/trends?${withPlayer(player, { periods: String(periods) })}`, "Failed to fetch trends");
