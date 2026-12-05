import { useCallback, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Board from "@/components/Board";
import { Chess, type Square } from "chess.js";
import { DEMO_PUZZLE } from "@/lib/landingSamples";
import { LANDING } from "@/lib/brand";
import { buttonVariants } from "@/components/ui/buttonVariants";

type Status = "playing" | "solved" | "wrong";

const SELECTED = { backgroundColor: "rgba(250,204,21,0.45)" };
const TARGET = { background: "radial-gradient(circle, rgba(0,0,0,0.25) 22%, transparent 24%)" };
const HINT = { backgroundColor: "rgba(59,130,246,0.45)" };
const LIGHT = { backgroundColor: "#f0d9b5" };
const DARK = { backgroundColor: "#b58863" };

/**
 * The landing page's demo puzzle. Static data only (landingSamples.ts): it makes no API calls and
 * records nothing (AGENTS rule 15). Drag or click a piece to move; a wrong move can be retried.
 * `signedIn` hides the sign-up button (the onboarding wizard's sample, ADR 0021).
 */
export default function DemoPuzzle({ signedIn = false }: { signedIn?: boolean }) {
  const chessRef = useRef(new Chess(DEMO_PUZZLE.fen));
  const [fen, setFen] = useState<string>(DEMO_PUZZLE.fen);
  const [status, setStatus] = useState<Status>("playing");
  const [selected, setSelected] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [tried, setTried] = useState<string | null>(null);

  const targets = useMemo(
    () => (selected ? chessRef.current.moves({ square: selected as Square, verbose: true }).map((m) => m.to) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, fen],
  );

  const tryMove = useCallback(
    (from: string, to: string): boolean => {
      if (status === "solved") return false;
      const chess = chessRef.current;
      let san: string;
      try {
        const move = chess.move({ from, to, promotion: "q" });
        if (!move) return false;
        san = move.san;
      } catch {
        return false;
      }
      setSelected(null);
      if (`${from}${to}` === DEMO_PUZZLE.solutionUci) {
        setFen(chess.fen());
        setStatus("solved");
      } else {
        chess.undo();
        setFen(chess.fen());
        setTried(san);
        setStatus("wrong");
      }
      return true;
    },
    [status],
  );

  const onSquareClick = useCallback(
    ({ square }: { square: string }) => {
      if (status === "solved") return;
      if (selected && targets.includes(square as Square)) {
        tryMove(selected, square);
        return;
      }
      const piece = chessRef.current.get(square as Square);
      setSelected(piece && piece.color === "w" ? square : null);
    },
    [selected, targets, status, tryMove],
  );

  const reset = () => {
    chessRef.current = new Chess(DEMO_PUZZLE.fen);
    setFen(DEMO_PUZZLE.fen);
    setStatus("playing");
    setSelected(null);
    setHint(false);
    setTried(null);
  };

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (hint && status !== "solved") squareStyles[DEMO_PUZZLE.solutionUci.slice(0, 2)] = HINT;
  if (selected) squareStyles[selected] = SELECTED;
  for (const t of targets) squareStyles[t] = { ...squareStyles[t], ...TARGET };

  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="mx-auto w-full max-w-[22rem]" data-testid="demo-board">
        <Board
          fen={fen}
          label="Demo puzzle"
          onTypedMove={(uci) => tryMove(uci.slice(0, 2), uci.slice(2, 4))}
          typingDisabled={status === "solved"}
          options={{
            id: "landing-demo",
            boardOrientation: "white",
            darkSquareStyle: DARK,
            lightSquareStyle: LIGHT,
            squareStyles,
            allowDragging: status !== "solved",
            onPieceDrop: ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) =>
              targetSquare ? tryMove(sourceSquare, targetSquare) : false,
            onSquareClick,
          }}
        />
      </div>
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">{LANDING.demoBody}</p>
        <div aria-live="polite" className="min-h-[4.5rem]">
          {status === "playing" && <p className="font-medium">White to move.</p>}
          {status === "wrong" && (
            <p className="font-medium text-amber-700 dark:text-amber-400">
              {tried} isn't it. Look for a move that attacks two things at once.
            </p>
          )}
          {status === "solved" && (
            <div className="space-y-1">
              <p className="font-medium text-emerald-700 dark:text-emerald-400">
                {DEMO_PUZZLE.solutionSan} — correct!
              </p>
              <p className="text-muted-foreground">
                The knight checks the king and attacks the rook on a8: {DEMO_PUZZLE.lineSan}. In the app, puzzles
                like this come from the moments you missed in your own games.
              </p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {status !== "solved" && (
            <button
              type="button"
              onClick={() => setHint(true)}
              disabled={hint}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {hint ? "The highlighted piece moves" : "Hint"}
            </button>
          )}
          {status !== "playing" && (
            <button type="button" onClick={reset} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Reset
            </button>
          )}
          {status === "solved" && !signedIn && (
            <Link
              to="/register"
              className={buttonVariants({ size: "sm" })}
            >
              {LANDING.primaryCta} →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
