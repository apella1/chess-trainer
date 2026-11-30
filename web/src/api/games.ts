import { apiFetch, ensureOk, getJson, withPlayer } from "@/api/http";
import type { GameDetail, GameUploadResponse, GamesFilters, PagedGames } from "@/types/games";

const BASE = "/api/games";

/** A linked player's games; `player` defaults to your own (ADR 0017). */
export async function fetchGames(player: string | undefined, filters: GamesFilters = {}): Promise<PagedGames> {
  const params = withPlayer(player);
  if (filters.result) params.set("result", filters.result);
  if (filters.color) params.set("color", filters.color);
  if (filters.timeClass) params.set("timeClass", filters.timeClass);
  if (filters.page != null) params.set("page", String(filters.page));
  if (filters.size != null) params.set("size", String(filters.size));
  return getJson<PagedGames>(`${BASE}?${params}`, "Failed to fetch games");
}

export const fetchGame = (id: string) => getJson<GameDetail>(`${BASE}/${id}`, "Failed to fetch game");

/** Upload PGN games to your own player (followed players' games come only from chess.com). */
export async function uploadPgn(file: File): Promise<GameUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await ensureOk(
    await apiFetch(`${BASE}/upload`, { method: "POST", body: formData }),
    "Upload failed",
  );
  return res.json() as Promise<GameUploadResponse>;
}
