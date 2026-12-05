import type { Forecast, Skill } from "@/types/plan";

export const AREA_LABEL: Record<string, string> = {
  reviews: "Reviews",
  tactics: "Tactics",
  endgame: "Endgames",
  openings: "Openings",
  clock: "Clock",
  game_review: "Game review",
  practice: "Practice game",
};

/** What an item's done/target counts, by kind (puzzles unless listed). */
const ITEM_UNIT: Record<string, string> = {
  course: "positions",
  game_review: "game reviewed yourself",
  playout: "endgames played out",
  repertoire: "repertoire positions drilled",
  practice_game: "practice game played",
};
export const itemUnit = (kind: string) => ITEM_UNIT[kind] ?? "puzzles";

export const TIME_CLASS_CHOICES = ["rapid", "blitz", "bullet", "daily"] as const;

const signedNumber = (n: number) => `${n >= 0 ? "+" : ""}${Math.round(n)}`;

/** Plain words for a forecast, always with its interval or its missing sample (ADR 0035 §4). */
export function forecastText(f: Forecast, targetRating: number, minGames: number, minSpanDays: number, windowDays: number): string {
  if (f.status === "not_enough_games") {
    return `A forecast needs at least ${minGames} rated games spread over ${minSpanDays} days in the last ${windowDays}; you have ${f.games} over ${Math.round(f.spanDays)} days. Keep playing and it will appear.`;
  }
  const trend = `Your rating moved ${signedNumber(f.trendPer30Days ?? 0)} a month over ${f.games} games (likely between ${signedNumber(f.trendLow ?? 0)} and ${signedNumber(f.trendHigh ?? 0)}).`;
  const projection = `At that pace you would be near ${f.projected} by the target date, likely between ${f.projectedLow} and ${f.projectedHigh}.`;
  const verdict =
    f.status === "on_pace"
      ? `Even the low end reaches ${targetRating}: you are on pace.`
      : f.status === "behind"
        ? `Even the high end falls short of ${targetRating}: you need about ${signedNumber(f.neededPer30Days ?? 0)} a month.`
        : `${targetRating} is inside that range, so it could go either way; about ${signedNumber(f.neededPer30Days ?? 0)} a month gets you there.`;
  return `${trend} ${projection} ${verdict}`;
}

export const FORECAST_LABEL: Record<Forecast["status"], string> = {
  on_pace: "On pace",
  behind: "Behind",
  uncertain: "Too close to call",
  not_enough_games: "Not enough games yet",
};

export function skillValue(s: Pick<Skill, "value" | "unit" | "key">): string {
  if (s.value === null) return "No data yet";
  const digits = s.key === "tactics" || s.key === "calculation" ? 0 : s.key === "openings" ? 2 : 1;
  return `${s.value.toFixed(digits)}${s.unit}`;
}

export function skillTarget(s: Pick<Skill, "target" | "unit" | "key" | "higherIsBetter">): string {
  const digits = s.key === "tactics" || s.key === "calculation" ? 0 : s.key === "openings" ? 2 : 1;
  return `${s.higherIsBetter ? "at least" : "at most"} ${s.target.toFixed(digits)}${s.unit}`;
}

/** Minimum date for the goal form: tomorrow (UTC), as yyyy-mm-dd. */
export function tomorrow(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return d.toISOString().slice(0, 10);
}
