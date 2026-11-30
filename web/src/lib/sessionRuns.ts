import { DRILL_TIME_LIMIT_MS } from "@/lib/drills";

/** A session in progress: its own queue snapshot, so refetches never change it mid-run. */
export interface Run {
  id: number;
  focus: string[];
  /** Source-mistake tag filter (drills). */
  tag?: string;
  /** Per-puzzle limit for timed drills. */
  timeLimitMs?: number;
  /** Train one game's mistakes. */
  gameId?: string;
  /** Header and summary label. */
  label?: string;
}

/**
 * A session started from a link elsewhere in the app (AGENTS rule 12 bridges):
 * `?focus=a,b` (weakness card), `?game=<id>` (game and review), `?tag=<tag>` (a timed drill).
 */
export function runFromParams(params: URLSearchParams): Run | null {
  const focus = (params.get("focus") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const tag = params.get("tag")?.trim() || undefined;
  const gameId = params.get("game")?.trim() || undefined;
  if (focus.length === 0 && !tag && !gameId) return null;
  return {
    id: Date.now(),
    focus,
    tag,
    gameId,
    timeLimitMs: tag ? DRILL_TIME_LIMIT_MS : undefined,
    label: gameId ? "This game's mistakes" : tag ? `Drill: ${tag.replace(/_/g, " ")}` : undefined,
  };
}
