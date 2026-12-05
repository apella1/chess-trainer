import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { describePosition, moveInWords, movesBetween, parseTypedMove, pieceAt, pieceName } from "@/lib/boardText";

const START = new Chess().fen();

describe("describePosition", () => {
  it("lists each side's pieces by type and square, and the side to move", () => {
    const words = describePosition("4k3/8/8/8/8/8/4P3/4K2R w K - 0 1");
    expect(words.white).toBe("king e1; rook h1; pawn e2");
    expect(words.black).toBe("king e8");
    expect(words.toMove).toBe("White to move.");
  });

  it("plurals and orders the start position", () => {
    const words = describePosition(START);
    expect(words.white).toBe("king e1; queen d1; rooks a1, h1; bishops c1, f1; knights b1, g1; pawns a2, b2, c2, d2, e2, f2, g2, h2");
  });

  it("names check, checkmate and stalemate", () => {
    expect(describePosition("4k3/8/8/8/8/8/8/4KR2 b - - 0 1").toMove).toBe("Black to move.");
    expect(describePosition("4k3/8/8/8/8/8/8/4R1K1 b - - 0 1").toMove).toBe("Black to move, in check.");
    expect(describePosition("R3k3/8/4K3/8/8/8/8/8 b - - 0 1").toMove).toBe("Black is checkmated.");
    expect(describePosition("k7/2Q5/1K6/8/8/8/8/8 b - - 0 1").toMove).toBe("Black is stalemated.");
  });
});

describe("pieces", () => {
  it("names a piece and reads it from a square", () => {
    expect(pieceName("N")).toBe("White knight");
    expect(pieceName("q")).toBe("Black queen");
    expect(pieceAt(START, "g1")).toBe("N");
    expect(pieceAt(START, "e4")).toBeNull();
  });
});

describe("moves in words", () => {
  it("reads a move, a capture, castling, promotion and check", () => {
    const c = new Chess("r3k3/1P6/8/3p4/4P3/8/8/R3K2R w KQq - 0 1");
    expect(moveInWords(c.move("exd5"))).toBe("Pawn takes d5");
    c.undo();
    expect(moveInWords(c.move("O-O"))).toBe("Castles kingside");
    c.undo();
    expect(moveInWords(c.move("bxa8=Q+"))).toBe("Pawn takes a8, promotes to queen, check");
  });

  it("finds one move or a move and the reply between positions", () => {
    const c = new Chess();
    c.move("e4");
    const one = c.fen();
    c.move("e5");
    expect(movesBetween(START, one)?.map((m) => m.san)).toEqual(["e4"]);
    expect(movesBetween(START, c.fen())?.map((m) => m.san)).toEqual(["e4", "e5"]);
    expect(movesBetween(START, START)).toEqual([]);
    expect(movesBetween(START, "4k3/8/8/8/8/8/8/4K3 w - - 0 1")).toBeNull();
  });
});

describe("parseTypedMove", () => {
  it("takes SAN and UCI, with or without dashes and zeros for castling", () => {
    expect(parseTypedMove(START, "Nf3")).toEqual({ ok: true, uci: "g1f3", san: "Nf3" });
    expect(parseTypedMove(START, " g1f3 ")).toEqual({ ok: true, uci: "g1f3", san: "Nf3" });
    expect(parseTypedMove(START, "e2-e4")).toMatchObject({ ok: true, uci: "e2e4" });
    expect(parseTypedMove("4k3/8/8/8/8/8/8/4K2R w K - 0 1", "0-0")).toMatchObject({ ok: true, san: "O-O" });
  });

  it("promotes to the typed piece, a queen by default", () => {
    const fen = "4k3/P7/8/8/8/8/8/4K3 w - - 0 1";
    expect(parseTypedMove(fen, "a8=N")).toMatchObject({ ok: true, uci: "a7a8n" });
    expect(parseTypedMove(fen, "a7a8")).toMatchObject({ ok: true, uci: "a7a8q" });
  });

  it("explains an empty, illegal or ambiguous move", () => {
    expect(parseTypedMove(START, "")).toEqual({ ok: false, error: "Type a move, for example e4 or Nf3." });
    expect(parseTypedMove(START, "Ke2")).toEqual({ ok: false, error: "Ke2 is not a legal move here." });
    const twoKnights = "4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1";
    expect(parseTypedMove(twoKnights, "Nd2")).toEqual({ ok: false, error: "Nd2 could be Nbd2 or Nfd2. Type which one." });
    expect(parseTypedMove(twoKnights, "Nbd2")).toMatchObject({ ok: true, uci: "b1d2" });
  });
});
