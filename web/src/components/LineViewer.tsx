import { useState } from "react";
import { Chessboard } from "react-chessboard";
import { parseLine } from "@/lib/training";
import { getBoardTheme } from "@/lib/theme";
import { useTheme } from "@/hooks/useTheme";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";
import { symbolPieces } from "@/components/chess-pieces";
import type { CourseLine } from "@/types/training";

const MARK_STYLE: Record<string, string> = {
  "?": "text-red-600 dark:text-red-400",
  "??": "text-red-600 dark:text-red-400",
  "?!": "text-amber-600 dark:text-amber-400",
};

/** A course line on a board: step through its moves; mistakes and inaccuracies are marked. */
export default function LineViewer({ line, orientation = "white" }: { line: CourseLine; orientation?: "white" | "black" }) {
  const { start, moves } = parseLine(line.moves);
  const [ply, setPly] = useState(moves.length);
  const { settings } = useTheme();
  const boardTheme = getBoardTheme(settings.boardThemeId);
  const pieces = settings.pieceStyleId === "symbol" ? symbolPieces : undefined;
  const fen = ply === 0 ? start : moves[ply - 1].fen;

  return (
    <div className="rounded-lg border p-3">
      <p className="mb-2 text-sm font-medium">{line.name}</p>
      <div className="mx-auto max-w-xs">
        <Chessboard options={{
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
          lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
          ...(pieces ? { pieces } : {}),
        }} />
      </div>
      <div className="mt-2 flex items-center justify-center gap-1">
        <button type="button" aria-label="Start of the line" disabled={ply === 0} onClick={() => setPly(0)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}>⏮</button>
        <button type="button" aria-label="Previous move" disabled={ply === 0} onClick={() => setPly(ply - 1)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}>◀</button>
        <span className="min-w-14 text-center text-xs tabular-nums text-muted-foreground">{ply} / {moves.length}</span>
        <button type="button" aria-label="Next move" disabled={ply === moves.length} onClick={() => setPly(ply + 1)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}>▶</button>
        <button type="button" aria-label="End of the line" disabled={ply === moves.length} onClick={() => setPly(moves.length)}
          className={buttonVariants({ variant: "secondary", size: "sm" })}>⏭</button>
      </div>
      <ol className="mt-2 flex flex-wrap gap-x-1 gap-y-0.5 text-sm" aria-label={`Moves of ${line.name}`}>
        {moves.map((m) => (
          <li key={m.ply}>
            {m.ply % 2 === 1 && <span className="text-muted-foreground">{(m.ply + 1) / 2}.</span>}
            <button
              type="button"
              onClick={() => setPly(m.ply)}
              aria-current={m.ply === ply ? "step" : undefined}
              className={cn("rounded px-1 hover:bg-muted", m.ply === ply && "bg-primary/10 font-medium", MARK_STYLE[m.mark])}
            >
              {m.san}{m.mark}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
