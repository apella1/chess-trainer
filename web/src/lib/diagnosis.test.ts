import { describe, expect, it } from "vitest";
import { costAction, costInWords, costLabel, movementText, periodLabel, priorityLink, signed } from "@/lib/diagnosis";
import type { CostGroup } from "@/types/diagnosis";

const group = (key: string): CostGroup => ({
  key,
  mistakes: 3,
  games: 2,
  pointsLost: 0.9,
  pointsPerGame: 0.09,
  resultTurningGames: 1,
  evidence: [{ gameId: "g1", ply: 21, playedAt: null, opponent: "opp", pointsLost: 0.6 }],
});

describe("diagnosis helpers", () => {
  it("puts points per game in plain words", () => {
    expect(costInWords(0.12)).toBe("costs you about a win every 8 games");
    expect(costInWords(0)).toBe("costs you almost nothing");
    expect(costInWords(1.4)).toBe("costs you about a whole game's points every game");
  });

  it("labels groups by dimension", () => {
    expect(costLabel("type", "hanging_piece")).toBe("Hanging Piece");
    expect(costLabel("phase", "endgame")).toBe("Endgame");
    expect(costLabel("opening", "Italian Game")).toBe("Italian Game");
  });

  it("links a mistake type to a focused session and other groups to their costliest move", () => {
    expect(costAction("type", group("missed_fork"))).toEqual({ to: "/sessions?focus=missed_fork", label: "Practise it" });
    expect(costAction("type", group("other"))).toEqual({ to: "/games/g1?ply=21", label: "See the costliest move" });
    expect(costAction("opening", group("Italian Game"))?.to).toBe("/games/g1?ply=21");
    expect(costAction("phase", { ...group("endgame"), evidence: [] })).toBeNull();
  });

  it("links priorities to their theme, else to a focused session", () => {
    expect(priorityLink({ type: "hanging_piece", pointsPerGame: 0.2, themeId: "hanging-piece", themeTitle: "Hanging pieces" })).toEqual({
      to: "/training/themes/hanging-piece",
      label: "Practise Hanging pieces",
    });
    expect(priorityLink({ type: "conversion", pointsPerGame: 0.1, themeId: null, themeTitle: null }).to).toBe("/sessions?focus=conversion");
  });

  it("formats movement, signs, and periods", () => {
    expect(movementText({ key: "x", pointsPerGame: 0.1, resultTurningGames: 0, previousPointsPerGame: 0.2, movement: "better" })).toBe(
      "costing less than last report",
    );
    expect(signed(12)).toBe("+12");
    expect(signed(-5)).toBe("−5");
    expect(signed(0)).toBe("±0");
    expect(signed(null)).toBe("—");
    expect(periodLabel("2026-11-16T00:00:00Z", "2026-11-23T00:00:00Z")).toMatch(/16.*22/);
  });
});

describe("trend helpers", () => {
  it("averages over a rolling window", async () => {
    const { rollingMean } = await import("@/lib/diagnosis");
    expect(rollingMean([2, 4, 6, 8], 2)).toEqual([2, 3, 5, 7]);
  });

  it("prefers rapid, else the most played time class", async () => {
    const { defaultTimeClass } = await import("@/lib/diagnosis");
    expect(defaultTimeClass({ blitz: 9, rapid: 1 })).toBe("rapid");
    expect(defaultTimeClass({ blitz: 9, bullet: 12 })).toBe("bullet");
    expect(defaultTimeClass({})).toBeNull();
  });
});
