import { apiFetch, ensureOk } from "@/api/http";

// Your players come with the account (`fetchMe`), and following happens by syncing a player
// (`startSync`), so the web app only needs unfollow here. GET/POST /api/players stay in the API.

/** Stop following. Their games stay; you just stop seeing them. */
export async function unfollowPlayer(username: string): Promise<void> {
  await ensureOk(
    await apiFetch(`/api/players/${encodeURIComponent(username)}`, { method: "DELETE" }),
    "Could not unfollow",
  );
}
