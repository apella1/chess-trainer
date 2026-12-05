import { useState } from "react";
import { Chess, type Square } from "chess.js";
import Board from "@/components/Board";

interface MoveBoardProps {
  fen: string;
  orientation: "white" | "black";
  /** Called with a legal move (a pawn reaching the last rank becomes a queen unless typed otherwise). */
  onMove: (move: { uci: string; san: string; fenAfter: string }) => void;
  disabled?: boolean;
  /** What the board is for, for screen readers. */
  label?: string;
}

/**
 * A board that accepts one legal move by drag, click or typing and reports it; the parent owns the
 * position. Typing and the position in words come from Board (ADR 0042 §3).
 */
export default function MoveBoard({ fen, orientation, onMove, disabled = false, label = "Board" }: MoveBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);

  function tryMove(from: string, to: string, promotion = "q"): boolean {
    if (disabled) return false;
    const chess = new Chess(fen);
    try {
      const m = chess.move({ from, to, promotion });
      setSelected(null);
      onMove({ uci: `${m.from}${m.to}${m.promotion ?? ""}`, san: m.san, fenAfter: chess.fen() });
      return true;
    } catch {
      return false;
    }
  }

  const targets = selected && !disabled ? new Chess(fen).moves({ square: selected as Square, verbose: true }).map((m) => m.to) : [];
  const squareStyles: Record<string, React.CSSProperties> = {};
  if (selected) squareStyles[selected] = { backgroundColor: "rgba(255, 213, 79, 0.6)" };
  for (const sq of targets) {
    squareStyles[sq] = { background: "radial-gradient(circle, rgba(0,0,0,0.25) 28%, transparent 30%)", borderRadius: "50%" };
  }

  return (
    <Board
      fen={fen}
      label={label}
      onTypedMove={(uci) => tryMove(uci.slice(0, 2), uci.slice(2, 4), uci[4] ?? "q")}
      typingDisabled={disabled}
      options={{
        boardOrientation: orientation,
        allowDragging: !disabled,
        squareStyles,
        onPieceDrop: ({ sourceSquare, targetSquare }) => tryMove(sourceSquare, targetSquare ?? ""),
        onSquareClick: ({ square }) => {
          if (disabled) return;
          if (selected && targets.includes(square as Square)) {
            tryMove(selected, square);
            return;
          }
          const chess = new Chess(fen);
          const piece = chess.get(square as Square);
          setSelected(piece && piece.color === chess.turn() ? square : null);
        },
      }}
    />
  );
}
