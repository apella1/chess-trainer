import { describe, expect, it } from "vitest";
import { comparisonText, describeRecommendation, missing } from "@/lib/progress";
import type { Gates, Recommendation, WeaknessProgress } from "@/types/progress";

const gates: Gates = { minGames: 10, minMoves: 300, windowGames: 50, recentGames: 20, minPractice: 5, strugglingAccuracy: 0.6, zThreshold: 1.96 };
const win = (games: number, moves: number, mistakes: number, enough = games >= 10 && moves >= 300) => ({
  games, moves, mistakes, ratePerHundred: moves ? (mistakes * 100) / moves : 0, enough, from: null, to: null,
});
const weakness = (over: Partial<WeaknessProgress>): WeaknessProgress => ({
  type: "hanging_piece", practiceStartedAt: "2026-11-30T00:00:00Z", attempts: 6, recentAttempts: 6, recentSolved: 2,
  recent: win(20, 400, 10), baseline: win(30, 600, 30), since: win(15, 300, 15), direction: "no_clear_change",
  persistent: true, struggling: true, ...over,
});

describe("comparisonText", () => {
  it("states each direction as an observation, never as a cause", () => {
    for (const direction of ["fewer", "more", "no_clear_change"] as const) {
      const text = comparisonText(weakness({ direction }), gates)!;
      expect(text).toMatch(/per 100 moves/);
      expect(text).not.toMatch(/because|thanks to|caused|due to|improved by/i);
    }
    expect(comparisonText(weakness({ direction: "fewer", since: win(15, 300, 0) }), gates)).toMatch(/^Fewer .*0\.00 in the 15 games since, against 5\.00 per 100 moves in the 30 games before/);
  });

  it("says explicitly when there is not enough data, and what is missing", () => {
    const text = comparisonText(weakness({ direction: "not_enough_data", since: win(3, 60, 3) }), gates)!;
    expect(text).toMatch(/^Not enough data yet\./);
    expect(text).toContain("3 of 10 games and 60 of 300 of your moves since you started");
    expect(missing(weakness({ since: win(3, 60, 3) }), gates)).not.toContain("before you started");
  });

  it("shows nothing for a type that is not practised", () => {
    expect(comparisonText(weakness({ baseline: null, since: null, direction: "not_practised" }), gates)).toBeNull();
  });
});

describe("describeRecommendation", () => {
  const evidence = { count: 7, windowGames: 20, attempts: null, solved: null, baselineRate: null, sinceRate: null, games: [] };
  const base = { type: "hanging_piece", themeId: null, themeTitle: null, courseId: null, courseTitle: null, gameId: null, gameTitle: null, followedUsername: null };

  it("states the evidence behind every kind", () => {
    const recs: Recommendation[] = [
      { ...base, kind: "session", evidence: { ...evidence, reason: "struggling", attempts: 6, solved: 2 } },
      { ...base, kind: "session", evidence: { ...evidence, reason: "persistent", windowGames: 15, baselineRate: 5, sinceRate: 5 } },
      { ...base, kind: "theme", themeId: "hanging-piece", themeTitle: "Hanging pieces", evidence: { ...evidence, reason: "recent_mistakes" } },
      { ...base, kind: "course", type: null, courseId: "ruy-lopez", courseTitle: "The Ruy Lopez", evidence: { ...evidence, reason: "opening_games", count: 4, windowGames: 100 } },
      { ...base, kind: "master_game", type: "opening_error", gameId: "g1", gameTitle: "Paul Morphy – Duke, 1858", evidence: { ...evidence, reason: "recent_mistakes" } },
      { ...base, kind: "followed_position", followedUsername: "bob", evidence: { ...evidence, reason: "recent_mistakes", games: [{ gameId: "g2", ply: 24, playedAt: null, player: "bob", opponent: "x" }] } },
    ];
    const views = recs.map(describeRecommendation);
    expect(views.map((v) => v.to)).toEqual([
      "/sessions?focus=hanging_piece", "/sessions?focus=hanging_piece", "/training/themes/hanging-piece",
      "/training/courses/ruy-lopez", "/games/g1", "/games/g2?ply=24",
    ]);
    expect(views[0].because).toBe("You solved 2 of your last 6 hanging piece puzzles.");
    expect(views[1].because).toMatch(/5\.00 per 100 moves in your 15 games since you started practising, against 5\.00 before/);
    expect(views[2].because).toBe("7 hanging piece mistakes in your last 20 games.");
    expect(views[3].because).toMatch(/^4 of your last 100 games reached this opening/);
    expect(views[5].title).toBe("See the same mistake in bob's games");
  });
});
