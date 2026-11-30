import { getJson, sendJson, withPlayer } from "@/api/http";
import type { DailyQueueResponse, PracticeSessionDto, RecordSessionRequest } from "@/types/sessions";
import type { TrendsResponse } from "@/types/stats";

/** Today's queue: your reviews and new puzzles from a linked player (default: your own). */
export function fetchTodayQueue(
  player: string | undefined,
  focus: string[] = [],
  tag?: string,
  gameId?: string,
): Promise<DailyQueueResponse> {
  const params = withPlayer(player);
  if (focus.length > 0) params.set("focus", focus.join(","));
  if (tag) params.set("tag", tag);
  if (gameId) params.set("gameId", gameId);
  return getJson<DailyQueueResponse>(`/api/sessions/today?${params}`, "Failed to fetch today's queue");
}

/** Sessions belong to the signed-in account. */
export const recordSession = (request: RecordSessionRequest) =>
  sendJson<PracticeSessionDto>("/api/sessions", "POST", request, "Failed to record session");

export const fetchRecentSessions = () => getJson<PracticeSessionDto[]>("/api/sessions", "Failed to fetch sessions");

export const fetchTrends = (player: string | undefined, periods = 6) =>
  getJson<TrendsResponse>(`/api/stats/trends?${withPlayer(player, { periods: String(periods) })}`, "Failed to fetch trends");
