import { describe, expect, it } from "vitest";
import { parseLine } from "@/lib/training";

describe("parseLine", () => {
  it("replays movetext with move numbers and keeps each move's mark", () => {
    const { moves } = parseLine("1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 dxc6 5.Nxe5?! Qd4");
    expect(moves.map((m) => m.san)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6", "dxc6", "Nxe5", "Qd4"]);
    expect(moves[8].mark).toBe("?!");
    expect(moves[9].mark).toBe("");
    expect(moves[9].ply).toBe(10);
  });

  it("stops at an illegal move instead of throwing", () => {
    const { moves } = parseLine("1.e4 e5 2.Ke3 Nc6");
    expect(moves.map((m) => m.san)).toEqual(["e4", "e5"]);
  });
});
