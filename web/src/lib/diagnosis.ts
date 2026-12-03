import { typeLabel } from "@/lib/mistakeTypes";
import { TIME_PRESSURE_TAG } from "@/lib/drills";
import type { CostGroup, ReportCost, ReportPriority } from "@/types/diagnosis";

export type CostDimension = "type" | "phase" | "opening";

const PHASE_LABELS: Record<string, string> = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" };

/** The name of a cost group: a mistake type's label, a phase, or the opening family as written. */
export function costLabel(dimension: CostDimension, key: string): string {
  if (dimension === "type") return typeLabel(key);
  if (dimension === "phase") return PHASE_LABELS[key] ?? key;
  return key;
}

/**
 * Points per game in plain words (ADR 0033: one point is a whole win). 0.12 points per game is a
 * win thrown away about every 8 games.
 */
export function costInWords(pointsPerGame: number): string {
  if (pointsPerGame <= 0) return "costs you almost nothing";
  const games = Math.round(1 / pointsPerGame);
  if (games <= 1) return "costs you about a whole game's points every game";
  return `costs you about a win every ${games} games`;
}

/** Where to practise a cost group: a focused session for a mistake type, else the costliest game. */
export function costAction(dimension: CostDimension, group: CostGroup): { to: string; label: string } | null {
  if (dimension === "type" && group.key !== "other") {
    return { to: `/sessions?focus=${encodeURIComponent(group.key)}`, label: "Practise it" };
  }
  const first = group.evidence[0];
  return first ? { to: `/games/${first.gameId}?ply=${first.ply}`, label: "See the costliest move" } : null;
}

export const TIME_PRESSURE_DRILL = `/sessions?tag=${TIME_PRESSURE_TAG}`;

const MOVEMENT_TEXT: Record<ReportCost["movement"], string> = {
  new: "new this time",
  worse: "costing more than last report",
  better: "costing less than last report",
  same: "about the same as last report",
};

export const movementText = (cost: ReportCost) => MOVEMENT_TEXT[cost.movement];

/** A priority's practice link: its theme when one trains it, else a focused session. */
export function priorityLink(p: ReportPriority): { to: string; label: string } {
  if (p.themeId) return { to: `/training/themes/${p.themeId}`, label: `Practise ${p.themeTitle ?? "the theme"}` };
  return { to: `/sessions?focus=${encodeURIComponent(p.type)}`, label: "Start a focused session" };
}

/** Signed rating change: "+12", "−5", "±0". */
export function signed(change: number | null): string {
  if (change === null) return "—";
  if (change > 0) return `+${change}`;
  if (change < 0) return `−${Math.abs(change)}`;
  return "±0";
}

export function periodLabel(startIso: string, endIso: string): string {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  // The end is exclusive: show the last day of the period.
  const end = new Date(new Date(endIso).getTime() - 1);
  return `${fmt(new Date(startIso))} – ${fmt(end)}`;
}

/** Games averaged in the accuracy trend. */
export const ACCURACY_ROLLING_GAMES = 10;

/** Mean of each value and the ones before it, up to [window] values. */
export function rollingMean(values: number[], window: number): number[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    return Math.round((slice.reduce((a, b) => a + b, 0) / slice.length) * 100) / 100;
  });
}

/** The time class to show first: rapid when played, else the most played one. */
export function defaultTimeClass(counts: Record<string, number>): string | null {
  if ((counts.rapid ?? 0) > 0) return "rapid";
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] ?? null;
}
