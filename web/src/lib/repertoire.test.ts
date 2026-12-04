import { describe, it, expect } from "vitest";
import { addFromGameLink, childrenByPosition, fenAfter, movetext, pathSan, positionKey, START_KEY } from "@/lib/repertoire";
import type { RepertoireMove } from "@/types/repertoire";

const move = (id: string, positionKey: string, afterKey: string): RepertoireMove => ({
  id, positionKey, afterKey, fenBefore: "", fenAfter: "", uci: id, san: id, by: "player", ply: 1, path: [], source: "manual",
  sourceRef: null, check: null, flagged: false, createdAt: "2026-12-04T00:00:00Z",
});

describe("repertoire helpers", () => {
  it("keys positions as the API does, from the initial position on", () => {
    expect(positionKey(fenAfter([])!)).toBe(START_KEY);
    expect(positionKey("8/8/8/8/8/8/8/K6k b - - 12 40")).toBe("8/8/8/8/8/8/8/K6k b - -");
  });

  it("groups moves by the position they are played in, so transpositions share children", () => {
    const children = childrenByPosition([move("a", START_KEY, "x"), move("b", "x", "y"), move("c", "x", "z")]);
    expect(children.get(START_KEY)!.map((m) => m.id)).toEqual(["a"]);
    expect(children.get("x")!.map((m) => m.id)).toEqual(["b", "c"]);
  });

  it("turns UCI paths into SAN and movetext, and stops at an illegal move", () => {
    expect(pathSan(["e2e4", "e7e5", "g1f3"])).toEqual(["e4", "e5", "Nf3"]);
    expect(movetext(["e4", "e5", "Nf3"])).toBe("1. e4 e5 2. Nf3");
    expect(pathSan(["e2e4", "e2e4"])).toEqual(["e4"]);
    expect(fenAfter(["e2e5"])).toBeNull();
  });

  it("links a game's line to the repertoire page", () => {
    expect(addFromGameLink("explorer", "black", "g1", 6)).toBe("/repertoire?color=black&add=explorer&game=g1&ply=6");
  });
});
