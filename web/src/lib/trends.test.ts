import { describe, it, expect } from "vitest";
import { trendDirections, trendRows } from "@/lib/trends";
import type { TrendPoint } from "@/types/stats";

const point = (period: string, type: string, ratePerHundred: number): TrendPoint => ({
  period, type, count: ratePerHundred > 0 ? 1 : 0, totalMoves: 100, ratePerHundred,
});

// Sep and Oct have hanging pieces; Nov was analyzed but has none (only an ignored threat).
const trends = [
  point("2026-11", "ignored_threat", 16.67),
  point("2026-10", "hanging_piece", 14.29),
  point("2026-09", "hanging_piece", 14.29),
];

describe("trends", () => {
  it("fills a type's missing analyzed months with a zero rate", () => {
    expect(trendRows(trends)).toEqual([
      { period: "2026-09", hanging_piece: 14.29, ignored_threat: 0 },
      { period: "2026-10", hanging_piece: 14.29, ignored_threat: 0 },
      { period: "2026-11", hanging_piece: 0, ignored_threat: 16.67 },
    ]);
  });

  it("marks a type that disappeared in the latest month as falling", () => {
    const directions = trendDirections(trends);
    expect(directions[0]).toMatchObject({
      type: "hanging_piece", firstRate: 14.29, lastRate: 0, firstPeriod: "2026-09", lastPeriod: "2026-11",
    });
    expect(directions[0].delta).toBeLessThan(0);
    expect(directions[1]).toMatchObject({ type: "ignored_threat", firstRate: 0, lastRate: 16.67 });
  });

  it("counts a month with no mistakes at all (an 'other' row with count 0) as zero", () => {
    const withCleanMonth = [point("2026-09", "missed_fork", 5), point("2026-10", "other", 0)];
    expect(trendDirections(withCleanMonth)).toEqual([expect.objectContaining({
      type: "missed_fork", firstRate: 5, lastRate: 0,
    })]);
  });

  it("needs two analyzed months to show a direction", () => {
    expect(trendDirections([point("2026-09", "missed_fork", 5)])).toEqual([]);
  });
});
