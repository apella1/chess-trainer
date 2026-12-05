import { describe, expect, it } from "vitest";
import { forecastText, itemUnit, skillTarget, skillValue, tomorrow } from "@/lib/plan";
import type { Forecast } from "@/types/plan";

const base: Forecast = {
  status: "on_pace", games: 30, spanDays: 60, currentRating: 1415, trendPer30Days: 30, trendLow: 22, trendHigh: 38,
  projected: 1490, projectedLow: 1450, projectedHigh: 1530, neededPer30Days: 10, daysLeft: 90,
};

describe("forecastText", () => {
  it("states the missing sample instead of a number", () => {
    const text = forecastText({ ...base, status: "not_enough_games", games: 5, spanDays: 4 }, 1600, 20, 14, 120);
    expect(text).toContain("at least 20 rated games");
    expect(text).toContain("you have 5 over 4 days");
    expect(text).not.toContain("1490");
  });

  it("always gives the interval with the projection", () => {
    expect(forecastText(base, 1400, 20, 14, 120)).toContain("between 1450 and 1530");
    expect(forecastText({ ...base, status: "behind", neededPer30Days: 62 }, 1600, 20, 14, 120)).toContain("+62 a month");
  });
});

describe("skills", () => {
  it("formats values and the direction of the target", () => {
    expect(skillValue({ key: "tactics", value: 1512.4, unit: "" })).toBe("1512");
    expect(skillValue({ key: "conversion", value: null, unit: "%" })).toBe("No data yet");
    expect(skillTarget({ key: "blunders", target: 3, unit: "", higherIsBetter: false })).toBe("at most 3.0");
  });
});

it("tomorrow is the next UTC day", () => {
  expect(tomorrow(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
});

describe("itemUnit", () => {
  it("names what each plan item counts", () => {
    expect(itemUnit("repertoire")).toBe("repertoire positions drilled");
    expect(itemUnit("practice_game")).toBe("practice game played");
    expect(itemUnit("playout")).toBe("endgames played out");
    expect(itemUnit("course")).toBe("positions");
    expect(itemUnit("tactics")).toBe("puzzles");
  });
});
