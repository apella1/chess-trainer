import type { TurningPointKind, Verdict } from "@/types/selfReview";

/** Display text for turning-point kinds (ADR 0036 §1). */
export const TURNING_POINT_LABELS: Record<TurningPointKind, string> = {
  swing: "Big swing",
  decisive: "Lost it here",
  missed_win: "Missed win",
};

/** Display text for the engine's verdict on a proposed move (ADR 0036 §2). */
export const VERDICT_TEXT: Record<Verdict, { label: string; className: string }> = {
  best: { label: "The engine's best move", className: "text-green-700 dark:text-green-400" },
  good: { label: "A good move", className: "text-green-700 dark:text-green-400" },
  inaccuracy: { label: "An inaccuracy", className: "text-yellow-700 dark:text-yellow-400" },
  mistake: { label: "A mistake", className: "text-orange-700 dark:text-orange-400" },
  blunder: { label: "A blunder", className: "text-red-700 dark:text-red-400" },
  unchecked: { label: "Not among the engine's top moves", className: "text-muted-foreground" },
};

/** "Lost it here · Big swing" for a turning point's kinds, the most telling first. */
export function turningPointLabel(kinds: TurningPointKind[]): string {
  const order: TurningPointKind[] = ["decisive", "missed_win", "swing"];
  return order.filter((k) => kinds.includes(k)).map((k) => TURNING_POINT_LABELS[k]).join(" · ");
}
