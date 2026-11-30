import { useQuery } from "@tanstack/react-query";
import { fetchMe } from "@/api/auth";
import { STORAGE_KEYS } from "@/lib/brand";
import { useStored, writeStored } from "@/lib/clientStore";
import type { Me } from "@/types/auth";
import type { Player } from "@/types/players";

export const ME_QUERY_KEY = ["me"] as const;

/** The signed-in account (null when signed out). Shared by the auth gate, shell, and pages. */
export function useMe() {
  return useQuery<Me | null>({ queryKey: ME_QUERY_KEY, queryFn: fetchMe, staleTime: 60_000 });
}

/** The player being viewed: one you follow if picked in the header, otherwise your own. */
export function useCurrentPlayer(): Player | null {
  const { data: me } = useMe();
  const stored = useStored(STORAGE_KEYS.username, STORAGE_KEYS.usernameEvent);
  if (!me) return null;
  return me.players.find((p) => p.username === stored) ?? me.players.find((p) => p.relation === "self") ?? null;
}

/**
 * The chess.com username of the player being viewed ("" until the account has loaded). Pages pass
 * it as the API's `player` parameter; the API checks the account links it (ADR 0017).
 */
export function usePlayer(): string {
  return useCurrentPlayer()?.username ?? "";
}

/** Switch the viewed player. Every component using usePlayer re-renders. */
export function selectPlayer(username: string | null) {
  writeStored(STORAGE_KEYS.username, STORAGE_KEYS.usernameEvent, username?.trim() || null);
}
