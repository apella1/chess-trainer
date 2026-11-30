import { useSyncExternalStore } from "react";

/**
 * Small browser-storage values that several components share (username, preferences, the
 * active sync). Writes dispatch a window event so every subscriber in this tab re-renders; the
 * "storage" event covers other tabs. Storage can be unavailable (private mode), so every access
 * is guarded. This is client state only: server data stays in TanStack Query (AGENTS rule 13).
 */
type Area = "local" | "session";

function area(which: Area): Storage | null {
  try {
    return which === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readStored(key: string, which: Area = "local"): string | null {
  try {
    return area(which)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Write (or remove, with null) a value and notify subscribers. */
export function writeStored(key: string, event: string, value: string | null, which: Area = "local") {
  try {
    const store = area(which);
    if (value === null) store?.removeItem(key);
    else store?.setItem(key, value);
  } catch {
    // Storage unavailable: subscribers still re-read (and get null).
  }
  window.dispatchEvent(new Event(event));
}

/** The raw stored string, kept current across components and tabs. */
export function useStored(key: string, event: string, which: Area = "local"): string | null {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener(event, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(event, onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    () => readStored(key, which),
  );
}
