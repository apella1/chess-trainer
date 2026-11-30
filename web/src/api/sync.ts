import { getJson, sendJson } from "@/api/http";
import type { SyncProgress, SyncResponse } from "@/types/sync";

/** Import a player's games from chess.com. Syncing a player you do not link yet follows them. */
export const startSync = (username: string) => sendJson<SyncResponse>("/api/sync", "POST", { username }, "Sync failed");

export const fetchSyncProgress = (syncId: string) =>
  getJson<SyncProgress>(`/api/sync/${syncId}`, "Failed to fetch sync progress");
