import { describe, it, expect } from "vitest";
import { formatClock, liveClockMs, opponentToMove, playFromEndgame, playFromGame, playFromRepertoire, clockAnnouncement } from "@/lib/play";
import type { PracticeGame } from "@/types/play";

const game = (over: Partial<PracticeGame>) =>
  ({ playerClockMs: 600_000, engineClockMs: 500_000, turn: "player", turnStartedAt: "2026-12-05T10:00:00Z", serverNow: "2026-12-05T10:00:05Z", ...over }) as PracticeGame;

describe("play helpers", () => {
  it("counts the running side's clock down from the server's turn start", () => {
    const g = game({});
    const now = Date.now();
    const shown = liveClockMs(g, "player", now);
    expect(shown).toBeGreaterThan(594_000);
    expect(shown).toBeLessThanOrEqual(595_000);
    expect(liveClockMs(g, "engine", now)).toBe(500_000);
    expect(liveClockMs(game({ turn: null }), "player", now)).toBe(600_000);
    expect(liveClockMs(game({ playerClockMs: 1000 }), "player", now)).toBe(0);
  });

  it("formats clocks, with tenths under a minute", () => {
    expect(formatClock(898_340)).toBe("14:58");
    expect(formatClock(42_300)).toBe("0:42.3");
    expect(formatClock(-5)).toBe("0:00.0");
  });

  it("gives the opponent the move to name a threat", () => {
    expect(opponentToMove("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2"))
      .toBe("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2");
  });

  it("links starts into the Play page", () => {
    expect(playFromRepertoire("m1")).toBe("/play?kind=repertoire&move=m1");
    expect(playFromEndgame("lib:opposition:win")).toBe("/play?kind=endgame&key=lib%3Aopposition%3Awin");
    expect(playFromGame("g1", 7)).toBe("/play?kind=game&game=g1&ply=7");
  });
});

describe("clockAnnouncement (ADR 0042)", () => {
  it("speaks once as the clock passes 60, 30 and 10 seconds", () => {
    expect(clockAnnouncement(61_000, 60_000)).toBe("1 minute left");
    expect(clockAnnouncement(60_000, 59_900)).toBeNull();
    expect(clockAnnouncement(30_100, 29_900)).toBe("30 seconds left");
    expect(clockAnnouncement(10_050, 9_950)).toBe("10 seconds left");
    expect(clockAnnouncement(5_000, 4_900)).toBeNull();
  });

  it("speaks the lowest threshold passed in one jump", () => {
    expect(clockAnnouncement(65_000, 9_000)).toBe("10 seconds left");
  });
});
