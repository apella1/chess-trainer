import { Chess, type Move, type Square } from "chess.js";

/*
 * Boards in words (ADR 0042 §3): the text alternative for every board, labels for its pieces,
 * and the moves between two positions for announcements.
 */

const NAMES: Record<string, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
const ORDER = ["k", "q", "r", "b", "n", "p"];

/** "White knight" for a piece letter (upper case is White). */
export function pieceName(letter: string): string {
  const side = letter === letter.toUpperCase() ? "White" : "Black";
  return `${side} ${NAMES[letter.toLowerCase()]}`;
}

/** The piece on [square] in [fen], as a FEN letter, or null. */
export function pieceAt(fen: string, square: string): string | null {
  const p = new Chess(fen).get(square as Square);
  if (!p) return null;
  return p.color === "w" ? p.type.toUpperCase() : p.type;
}

/** One side's pieces, kings first, squares in board order: "king g1, queen d1, pawns a2, b2". */
function sidePieces(chess: Chess, color: "w" | "b"): string {
  const byType = new Map<string, string[]>();
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === color) byType.set(sq.type, [...(byType.get(sq.type) ?? []), sq.square]);
    }
  }
  const parts = ORDER.filter((t) => byType.has(t)).map((t) => {
    const squares = byType.get(t)!.sort();
    const name = squares.length > 1 ? `${NAMES[t]}s` : NAMES[t];
    return `${name} ${squares.join(", ")}`;
  });
  return parts.length ? parts.join("; ") : "no pieces";
}

/** The position in words: each side's pieces, the side to move, and check. */
export function describePosition(fen: string): { white: string; black: string; toMove: string } {
  const chess = new Chess(fen);
  const side = chess.turn() === "w" ? "White" : "Black";
  let toMove = `${side} to move.`;
  if (chess.isCheckmate()) toMove = `${side} is checkmated.`;
  else if (chess.isStalemate()) toMove = `${side} is stalemated.`;
  else if (chess.inCheck()) toMove = `${side} to move, in check.`;
  return { white: sidePieces(chess, "w"), black: sidePieces(chess, "b"), toMove };
}

/** A move in words for announcements: "Knight f3", "Pawn takes d5", "Castles kingside", plus check. */
export function moveInWords(move: Move): string {
  let text: string;
  if (move.san.startsWith("O-O-O")) text = "Castles queenside";
  else if (move.san.startsWith("O-O")) text = "Castles kingside";
  else {
    const piece = NAMES[move.piece];
    text = `${piece[0].toUpperCase()}${piece.slice(1)} ${move.captured ? "takes " : ""}${move.to}`;
    if (move.promotion) text += `, promotes to ${NAMES[move.promotion]}`;
  }
  if (move.san.endsWith("#")) text += ", checkmate";
  else if (move.san.endsWith("+")) text += ", check";
  return text;
}

const placement = (fen: string) => fen.split(" ").slice(0, 2).join(" ");

/**
 * The moves that lead from [before] to [after]: one ply, or two (a move and the reply), else
 * null (a jump, a new position). For announcing what happened on the board.
 */
export function movesBetween(before: string, after: string): Move[] | null {
  if (placement(before) === placement(after)) return [];
  let chess: Chess;
  try {
    chess = new Chess(before);
  } catch {
    return null;
  }
  const target = placement(after);
  for (const first of chess.moves({ verbose: true })) {
    chess.move(first);
    if (placement(chess.fen()) === target) {
      chess.undo();
      return [first];
    }
    for (const second of chess.moves({ verbose: true })) {
      chess.move(second);
      const hit = placement(chess.fen()) === target;
      chess.undo();
      if (hit) {
        chess.undo();
        return [first, second];
      }
    }
    chess.undo();
  }
  return null;
}

export type ParsedMove = { ok: true; uci: string; san: string } | { ok: false; error: string };

const UCI = /^([a-h][1-8])-?([a-h][1-8])([qrbn])?$/i;

/** A typed move (SAN like Nf3, exd5, O-O, e8=Q, or UCI like g1f3), checked against [fen]. */
export function parseTypedMove(fen: string, text: string): ParsedMove {
  const input = text.trim().replace(/0/g, "O");
  if (!input) return { ok: false, error: "Type a move, for example e4 or Nf3." };
  const chess = new Chess(fen);
  const uci = input.match(UCI);
  try {
    const move = uci
      ? chess.move({ from: uci[1].toLowerCase(), to: uci[2].toLowerCase(), promotion: (uci[3] ?? "q").toLowerCase() })
      : chess.move(input);
    return { ok: true, uci: `${move.from}${move.to}${move.promotion ?? ""}`, san: move.san };
  } catch {
    // An ambiguous SAN (two knights can reach d2) gets a hint; anything else is not legal here.
    const candidates = chess.moves({ verbose: true }).filter((m) => m.san.replace(/[+#]/g, "").endsWith(input.replace(/[+#x]/g, "").slice(-2)) && m.san[0] === input[0]);
    if (!uci && candidates.length > 1) {
      return { ok: false, error: `${input} could be ${candidates.map((m) => m.san).join(" or ")}. Type which one.` };
    }
    return { ok: false, error: `${input} is not a legal move here.` };
  }
}
