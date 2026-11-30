import { describe, it, expect } from "vitest";
import { runFromParams } from "@/lib/sessionRuns";
import { DRILL_TIME_LIMIT_MS } from "@/lib/drills";

const run = (query: string) => runFromParams(new URLSearchParams(query));

describe("runFromParams (bridges into a session)", () => {
  it("starts nothing without parameters", () => {
    expect(run("")).toBeNull();
    expect(run("focus=")).toBeNull();
  });

  it("a weakness card starts a focused session", () => {
    expect(run("focus=missed_fork,hanging_piece")).toMatchObject({ focus: ["missed_fork", "hanging_piece"], timeLimitMs: undefined });
  });

  it("a game or review starts a session on that game's mistakes", () => {
    expect(run("game=g1")).toMatchObject({ gameId: "g1", focus: [], label: "This game's mistakes", timeLimitMs: undefined });
  });

  it("a tag starts a timed drill", () => {
    expect(run("tag=time_pressure")).toMatchObject({ tag: "time_pressure", timeLimitMs: DRILL_TIME_LIMIT_MS, label: "Drill: time pressure" });
  });
});
