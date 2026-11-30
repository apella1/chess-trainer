import { STORAGE_KEYS } from "@/lib/brand";
import { useStored, writeStored } from "@/lib/clientStore";

/**
 * The id of the sync this tab started. The Games page sets it; the activity pill follows the
 * sync from any page and clears it when the sync ends. The progress itself is server state and
 * lives in TanStack Query under ["sync-progress", id].
 */
export function useActiveSyncId(): string | null {
  return useStored(STORAGE_KEYS.activeSync, STORAGE_KEYS.activeSyncEvent, "session");
}

export function setActiveSyncId(id: string | null) {
  writeStored(STORAGE_KEYS.activeSync, STORAGE_KEYS.activeSyncEvent, id, "session");
}
