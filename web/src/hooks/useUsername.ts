import { STORAGE_KEYS } from "@/lib/brand";
import { readStored, useStored, writeStored } from "@/lib/clientStore";

/** The chess.com username the app is showing, shared by the shell and every page. */
export function useUsername(): string {
  return useStored(STORAGE_KEYS.username, STORAGE_KEYS.usernameEvent) ?? "";
}

export function getUsername(): string {
  return readStored(STORAGE_KEYS.username) ?? "";
}

/** Switch user. Every component using useUsername re-renders. */
export function saveUsername(name: string) {
  writeStored(STORAGE_KEYS.username, STORAGE_KEYS.usernameEvent, name.trim() || null);
}
