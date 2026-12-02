import { apiFetch, ensureOk, sendJson } from "@/api/http";
import type { Player } from "@/types/players";

// Your players come with the account (`fetchMe`), and following happens by syncing a player
// (`startSync`), so the web app only needs unfollow here. GET/POST /api/players stay in the API.

/** Stop following. Their games stay; you just stop seeing them. */
export async function unfollowPlayer(username: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/api/players/${encodeURIComponent(username)}`, { method: "DELETE" }),
    "Could not unfollow",
  );
}

/** Link a Lichess account to your own player (ADR 0028); the next sync imports its games. */
export const linkLichess = (username: string) =>
  sendJson<Player>("/api/players/me/lichess", "PUT", { username }, "Could not link the Lichess account");

/** Unlink it; the games already imported stay. */
export const unlinkLichess = () =>
  sendJson<Player>("/api/players/me/lichess", "DELETE", undefined, "Could not unlink the Lichess account");

/** Link the Lichess account of a player you follow (ADR 0032); syncing them then imports its games. */
export const linkPlayerLichess = (player: string, username: string) =>
  sendJson<Player>(`/api/players/${encodeURIComponent(player)}/lichess`, "PUT", { username }, "Could not link the Lichess account");

/** Unlink a followed player's Lichess account; the games already imported stay. */
export const unlinkPlayerLichess = (player: string) =>
  sendJson<Player>(`/api/players/${encodeURIComponent(player)}/lichess`, "DELETE", undefined, "Could not unlink the Lichess account");
