import { useEffect } from "react";
import { STORAGE_KEYS } from "@/lib/brand";
import { readStored, useStored, writeStored } from "@/lib/clientStore";

/** Settings-page preferences other than the board theme (lib/theme.ts) and dark mode. */
export interface Preferences {
  /** Show rank and file labels on boards. */
  coordinates: boolean;
  /** Play short tones for moves and results (lib/sound.ts). */
  sound: boolean;
  /** Settings → Text size: scales all text and layout (ADR 0042 §10). */
  textSize: TextSize;
}

export const TEXT_SIZES = ["default", "large", "larger"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
export const TEXT_SIZE_LABEL: Record<TextSize, string> = { default: "Default", large: "Large", larger: "Larger" };

export const DEFAULT_PREFERENCES: Preferences = { coordinates: true, sound: false, textSize: "default" };

export function parsePreferences(raw: string | null): Preferences {
  if (!raw) return DEFAULT_PREFERENCES;
  try {
    const p = JSON.parse(raw) as Partial<Preferences>;
    return {
      coordinates: typeof p.coordinates === "boolean" ? p.coordinates : DEFAULT_PREFERENCES.coordinates,
      sound: typeof p.sound === "boolean" ? p.sound : DEFAULT_PREFERENCES.sound,
      textSize: TEXT_SIZES.includes(p.textSize as TextSize) ? (p.textSize as TextSize) : DEFAULT_PREFERENCES.textSize,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function loadPreferences(): Preferences {
  return parsePreferences(readStored(STORAGE_KEYS.preferences));
}

export function usePreferences(): Preferences {
  return parsePreferences(useStored(STORAGE_KEYS.preferences, STORAGE_KEYS.preferencesEvent));
}

export function savePreferences(next: Preferences) {
  writeStored(STORAGE_KEYS.preferences, STORAGE_KEYS.preferencesEvent, JSON.stringify(next));
}

const DARK_EVENT = "chess-trainer-dark-mode-change";

export function useDarkMode(): boolean {
  return useStored(STORAGE_KEYS.darkMode, DARK_EVENT) === "true";
}

export function saveDarkMode(dark: boolean) {
  writeStored(STORAGE_KEYS.darkMode, DARK_EVENT, String(dark));
}

/** Keeps the `dark` class on <html> in step with the stored preference. Mount once. */
export function DarkModeSync() {
  const dark = useDarkMode();
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  return null;
}

/** Keeps `data-text-size` on <html> in step with Settings → Text size. Mount once. */
export function TextSizeSync() {
  const { textSize } = usePreferences();
  useEffect(() => {
    if (textSize === "default") delete document.documentElement.dataset.textSize;
    else document.documentElement.dataset.textSize = textSize;
  }, [textSize]);
  return null;
}
