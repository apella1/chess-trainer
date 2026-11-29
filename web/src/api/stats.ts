import type { WeaknessesResponse, TrendsResponse } from "@/types/stats";

export async function fetchWeaknesses(
  username: string,
  phase?: string,
): Promise<WeaknessesResponse> {
  const params = new URLSearchParams({ username });
  if (phase && phase !== "all") {
    params.set("phase", phase);
  }
  const res = await fetch(`/api/stats/weaknesses?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to fetch weaknesses: ${res.status}`);
  return res.json() as Promise<WeaknessesResponse>;
}

export async function fetchTrends(
  username: string,
  periods: number = 6,
): Promise<TrendsResponse> {
  const res = await fetch(
    `/api/stats/trends?username=${encodeURIComponent(username)}&periods=${periods}`,
  );
  if (!res.ok) throw new Error(`Failed to fetch trends: ${res.status}`);
  return res.json() as Promise<TrendsResponse>;
}
