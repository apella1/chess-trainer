import { useState } from "react";
import { Chessboard } from "react-chessboard";
import { Chess, type Square } from "chess.js";
import { symbolPieces } from "@/components/chess-pieces";
import { useTheme } from "@/hooks/useTheme";
import { usePreferences } from "@/lib/preferences";
import { getBoardTheme } from "@/lib/theme";

interface MoveBoardProps {
  fen: string;
  orientation: "white" | "black";
  /** Called with a legal move (a pawn reaching the last rank becomes a queen). */
  onMove: (move: { uci: string; san: string; fenAfter: string }) => void;
  disabled?: boolean;
}

/** A board that accepts one legal move by drag or click and reports it; the parent owns the position. */
export default function MoveBoard({ fen, orientation, onMove, disabled = false }: MoveBoardProps) {
  const { settings } = useTheme();
  const boardTheme = getBoardTheme(settings.boardThemeId);
  const pieces = settings.pieceStyleId === "symbol" ? symbolPieces : undefined;
  const { coordinates } = usePreferences();
  const [selected, setSelected] = useState<string | null>(null);

  function tryMove(from: string, to: string): boolean {
    if (disabled) return false;
    const chess = new Chess(fen);
    try {
      const m = chess.move({ from, to, promotion: "q" });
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
    <Chessboard options={{
      position: fen,
      boardOrientation: orientation,
      allowDragging: !disabled,
      darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
      lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
      ...(pieces ? { pieces } : {}),
      showNotation: coordinates,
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
    }} />
  );
}
