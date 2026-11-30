import { STORAGE_KEYS } from "@/lib/brand";
import { useStored, writeStored } from "@/lib/clientStore";

/** Where to go after signing in: only same-app paths, never another origin (open redirect). */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/sessions";
  if (next.startsWith("/login") || next.startsWith("/register")) return "/sessions";
  return next;
}

/**
 * Remember whether this browser was signed in when the app last checked. Public pages read it to
 * offer "Open the app" without calling the API (AGENTS rule 15). It is only a hint: the app still
 * checks the session, and a stale hint just leads to the sign-in page.
 */
export function rememberSignedIn(signedIn: boolean) {
  writeStored(STORAGE_KEYS.signedInHint, STORAGE_KEYS.signedInHintEvent, signedIn ? "1" : null);
}

export function useSignedInHint(): boolean {
  return useStored(STORAGE_KEYS.signedInHint, STORAGE_KEYS.signedInHintEvent) === "1";
}
