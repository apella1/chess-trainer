import { Chess } from "chess.js";

/** A UCI line in SAN from `fen` ("Nxe2 Bxf4"), stopping at the first move that does not apply. */
export function lineToSan(fen: string, uci: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const m of uci) {
    try {
      const move = chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.length > 4 ? m[4] : undefined });
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return sans;
}
