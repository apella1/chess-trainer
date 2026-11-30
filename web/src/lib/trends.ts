import type { TrendPoint } from "@/types/stats";

/**
 * Shapes `/api/stats/trends` for display. The API returns every analyzed month (a month with no
 * mistakes comes back as a single 0-count "other" row), but a type only has rows in months where
 * it occurred. Within an analyzed month, a missing type therefore means a rate of 0, not a gap.
 */

/** Analyzed months, oldest first. */
export function trendPeriods(trends: TrendPoint[]): string[] {
  return [...new Set(trends.map((t) => t.period))].sort();
}

/** Mistake types shown in trends (everything except the "other" catch-all). */
export function trendTypes(trends: TrendPoint[]): string[] {
  return [...new Set(trends.map((t) => t.type))].filter((t) => t !== "other");
}

/** Chart rows: one per analyzed month, with a rate for every type (0 where it did not occur). */
export function trendRows(trends: TrendPoint[]): Record<string, string | number>[] {
  const types = trendTypes(trends);
  return trendPeriods(trends).map((period) => {
    const row: Record<string, string | number> = { period };
    for (const type of types) row[type] = 0;
    for (const t of trends) {
      if (t.period === period && t.type !== "other") row[t.type] = t.ratePerHundred;
    }
    return row;
  });
}

export interface TrendDirection {
  type: string;
  firstPeriod: string;
  lastPeriod: string;
  firstRate: number;
  lastRate: number;
  /** lastRate - firstRate; negative means the type is falling. */
  delta: number;
}

/**
 * Per type, the rate in the first and in the last analyzed month, most improved first. Needs at
 * least two analyzed months.
 */
export function trendDirections(trends: TrendPoint[]): TrendDirection[] {
  const periods = trendPeriods(trends);
  if (periods.length < 2) return [];
  const firstPeriod = periods[0];
  const lastPeriod = periods[periods.length - 1];
  const rate = (type: string, period: string) =>
    trends.find((t) => t.type === type && t.period === period)?.ratePerHundred ?? 0;
  return trendTypes(trends)
    .map((type) => {
      const firstRate = rate(type, firstPeriod);
      const lastRate = rate(type, lastPeriod);
      return { type, firstPeriod, lastPeriod, firstRate, lastRate, delta: lastRate - firstRate };
    })
    .sort((a, b) => a.delta - b.delta);
}
