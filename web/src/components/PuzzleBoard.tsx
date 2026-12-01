import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import { Chess, type Square } from "chess.js";
import { fetchPuzzleHint, submitAttempt } from "@/api/puzzles";
import { useTheme } from "@/hooks/useTheme";
import { getBoardTheme } from "@/lib/theme";
import { usePreferences } from "@/lib/preferences";
import { playSound } from "@/lib/sound";
import { symbolPieces } from "@/components/chess-pieces";
import type { PuzzleDto } from "@/types/puzzles";
import { buttonVariants } from "@/components/ui/buttonVariants";
import CoachPanel from "@/components/CoachPanel";
import { COACH } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { lineToSan } from "@/lib/lines";

export type BoardStatus = "playing" | "solved" | "failed";

interface PuzzleBoardProps {
  /** Render with `key={puzzle.id}` so the board resets for each puzzle. */
  puzzle: PuzzleDto;
  /** Offer "Try Again" after a fail. Each retry records another attempt. */
  allowRetry?: boolean;
  /** Called after each judged attempt, once its result is known. */
  onResult?: (solved: boolean) => void;
  /** Extra controls under the result (for example "Next Puzzle"). */
  actions?: (status: BoardStatus) => ReactNode;
  /** Small text under the side panel. */
  footer?: ReactNode;
  /**
   * Timed drill: per-puzzle limit in ms. A countdown is shown, and running out records a failure
   * with timeMs = the limit. The limit is sent with the attempt so the API enforces it too.
   */
  timeLimitMs?: number;
}

/** How often the countdown re-renders. */
const COUNTDOWN_TICK_MS = 200;

/** Build the squareStyles overlay: selected piece highlight + valid move dots */
function buildSquareStyles(
  selectedSquare: string | null,
  validMoves: string[],
  hintSquares: Record<string, React.CSSProperties>,
): Record<string, React.CSSProperties> {
  const styles: Record<string, React.CSSProperties> = { ...hintSquares };

  if (selectedSquare) {
    // Highlight selected piece square
    styles[selectedSquare] = { backgroundColor: "rgba(255, 213, 79, 0.6)" };

    // Valid move dots — small circle on empty squares, ring on occupied squares
    for (const sq of validMoves) {
      styles[sq] = {
        background: `radial-gradient(circle, rgba(0,0,0,0.25) 28%, transparent 30%)`,
        borderRadius: "50%",
      };
    }
  }

  return styles;
}

/**
 * The Train board: one puzzle, judged on the first move by the server (ADR 0023), with hints and
 * the solution shown afterwards. Records each attempt (which also moves the Leitner schedule).
 * Once the attempt is judged, the coach can be asked about the puzzle (ADR 0022).
 */
export default function PuzzleBoard({
  puzzle, allowRetry = true, onResult, actions, footer, timeLimitMs,
}: PuzzleBoardProps) {
  const [status, setStatus] = useState<BoardStatus>("playing");
  const [timedOut, setTimedOut] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(timeLimitMs ?? null);
  /** Set when a move or the clock has decided this attempt, so only the first one counts. */
  const judgedRef = useRef(false);
  const chessRef = useRef<Chess>(new Chess(puzzle.fen));
  const initialFen = useRef<string>(chessRef.current.fen()).current;
  const [boardFen, setBoardFen] = useState<string>(initialFen);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [validMoves, setValidMoves] = useState<string[]>([]);
  const [hintSquares, setHintSquares] = useState<Record<string, React.CSSProperties>>({});
  const [hintsUsed, setHintsUsed] = useState(0);
  const [solution, setSolution] = useState<string[] | null>(null);
  const [movesTried, setMovesTried] = useState<string[]>([]);
  /** The server is judging the move. */
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set once an attempt has been recorded: the coach may now discuss the puzzle. */
  const [attempted, setAttempted] = useState(false);
  /**
   * Practice replay after a recorded attempt, where retries are not recorded (sessions): the
   * solution is already known, so the move is judged here and nothing is sent.
   */
  const [practice, setPractice] = useState(false);
  const startTimeRef = useRef<number>(Date.now());

  const { settings } = useTheme();
  const boardTheme = getBoardTheme(settings.boardThemeId);
  const pieces = settings.pieceStyleId === "symbol" ? symbolPieces : undefined;
  const { coordinates } = usePreferences();

  const attemptMutation = useMutation({
    mutationFn: (p: { moves: string[]; hints: number; timeMs: number }) =>
      submitAttempt(puzzle.id, {
        movesTried: p.moves, timeMs: p.timeMs, hintsUsed: p.hints,
        ...(timeLimitMs ? { timeLimitMs } : {}),
      }),
  });

  const { mutateAsync: submitResult } = attemptMutation;

  /** Apply a move. Returns true if legal. */
  const applyMove = useCallback((sourceSquare: string, targetSquare: string): boolean => {
    const chess = chessRef.current;
    if (status !== "playing" || judgedRef.current) return false;
    let promotion: string | undefined;
    try {
      const result = chess.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
      if (!result) return false;
      promotion = result.promotion;
    } catch {
      return false;
    }

    // The response time is taken when the move is made, which also stops the clock.
    judgedRef.current = true;
    const timeMs = Date.now() - startTimeRef.current;
    // Include the promotion piece: the solution's UCI does ("e7e8q").
    const uci = `${sourceSquare}${targetSquare}${promotion ?? ""}`;
    const newMoves = [...movesTried, uci];
    setMovesTried(newMoves);
    setBoardFen(chess.fen());
    setSelectedSquare(null);
    setValidMoves([]);
    setHintSquares({});
    setError(null);
    playSound("move");

    if (practice && solution) {
      const correct = uci === solution[0];
      playSound(correct ? "correct" : "wrong");
      setStatus(correct ? "solved" : "failed");
      return true;
    }
    setChecking(true);

    // The server judges the move and sends the solution back (ADR 0023).
    submitResult({ moves: newMoves, hints: hintsUsed, timeMs })
      .then((res) => {
        playSound(res.solved ? "correct" : "wrong");
        setStatus(res.solved ? "solved" : "failed");
        setSolution(res.solutionUci);
        setAttempted(true);
        onResult?.(res.solved);
      })
      .catch((e: Error) => {
        // Nothing was recorded: take the move back so it can be played again.
        chess.undo();
        setBoardFen(chess.fen());
        setMovesTried(movesTried);
        judgedRef.current = false;
        setError(`Your move could not be checked. ${e.message}`);
      })
      .finally(() => setChecking(false));
    return true;
  }, [status, movesTried, hintsUsed, submitResult, onResult, practice, solution]);

  // Timed drill countdown. Running out is a failed attempt with timeMs = the limit.
  useEffect(() => {
    if (!timeLimitMs || status !== "playing" || practice) return;
    const timer = setInterval(() => {
      if (judgedRef.current) return;
      const left = timeLimitMs - (Date.now() - startTimeRef.current);
      if (left > 0) {
        setRemainingMs(left);
        return;
      }
      judgedRef.current = true;
      clearInterval(timer);
      setRemainingMs(0);
      setTimedOut(true);
      playSound("timeout");
      setStatus("failed");
      setSelectedSquare(null);
      setValidMoves([]);
      onResult?.(false);
      submitResult({ moves: [], hints: hintsUsed, timeMs: timeLimitMs })
        .then((res) => {
          setSolution(res.solutionUci);
          setAttempted(true);
        })
        .catch((e: Error) => setError(`Your attempt could not be recorded. ${e.message}`));
    }, COUNTDOWN_TICK_MS);
    return () => clearInterval(timer);
  }, [timeLimitMs, status, hintsUsed, submitResult, onResult, practice]);

  /** Handle drag-and-drop */
  const handlePieceDrop = useCallback(({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    return applyMove(sourceSquare, targetSquare ?? "");
  }, [applyMove]);

  /** Handle click-to-move (chess.com style) */
  const handleSquareClick = useCallback(({ square }: { piece: { pieceType: string } | null; square: string }) => {
    const chess = chessRef.current;
    if (status !== "playing" || judgedRef.current) return;

    // If a piece is already selected
    if (selectedSquare) {
      // Clicking a valid target square → try to move
      if (validMoves.includes(square)) {
        applyMove(selectedSquare, square);
        return;
      }
      // Clicking the same square → deselect
      if (square === selectedSquare) {
        setSelectedSquare(null);
        setValidMoves([]);
        return;
      }
    }

    // Select the clicked square if it has a piece of the right colour
    const boardPiece = chess.get(square as Square);
    if (!boardPiece) {
      setSelectedSquare(null);
      setValidMoves([]);
      return;
    }

    const sideToMove = chess.turn() === "w" ? "white" : "black";
    const pieceColor = boardPiece.color === "w" ? "white" : "black";
    if (pieceColor !== sideToMove) {
      setSelectedSquare(null);
      setValidMoves([]);
      return;
    }

    // Highlight valid moves for this piece
    const moves = chess.moves({ square: square as Square, verbose: true });
    setSelectedSquare(square);
    setValidMoves(moves.map((m) => (m as { to: string }).to));
  }, [status, selectedSquare, validMoves, applyMove]);

  /** Restart the current puzzle (reset board to initial FEN) */
  const handleRestart = useCallback((asPractice = false) => {
    setPractice(asPractice);
    chessRef.current = new Chess(initialFen);
    setBoardFen(initialFen);
    setSelectedSquare(null);
    setValidMoves([]);
    setHintSquares({});
    setMovesTried([]);
    setStatus("playing");
    setTimedOut(false);
    setError(null);
    setRemainingMs(asPractice ? null : timeLimitMs ?? null);
    judgedRef.current = false;
    startTimeRef.current = Date.now();
  }, [initialFen, timeLimitMs]);

  const handleHint = () => {
    setHintsUsed((h) => h + 1);
    // Only the piece to move: the server never sends the destination (S7 1.5, ADR 0023).
    fetchPuzzleHint(puzzle.id)
      .then((hint) => {
        setHintSquares({ [hint.square]: { backgroundColor: "rgba(59,130,246,0.45)" } });
        setSelectedSquare(null);
        setValidMoves([]);
      })
      .catch((e: Error) => setError(`No hint right now. ${e.message}`));
  };

  const solutionSan = solution ? lineToSan(initialFen, solution) : null;
  const solutionText = solutionSan && solutionSan.length > 0 ? solutionSan.join(" ") : solution?.join(" ");

  const squareStyles = buildSquareStyles(selectedSquare, validMoves, hintSquares);
  const visibleThemes = puzzle.themes.filter((t) => t !== "other");

  return (
    <div className="flex flex-col gap-6">
    <div className="flex flex-col gap-6 md:flex-row">
      {/* Board */}
      <div className="flex-1">
        <div className="mx-auto max-w-md">
          <Chessboard
            options={{
              position: boardFen,
              boardOrientation: puzzle.sideToMove === "black" ? "black" : "white",
              darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
              lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
              ...(pieces ? { pieces } : {}),
              showNotation: coordinates,
              squareStyles,
              onPieceDrop: handlePieceDrop,
              onSquareClick: handleSquareClick,
            }}
          />
        </div>
      </div>

      {/* Side panel */}
      <div className="md:w-64">
        {timeLimitMs && remainingMs != null && (status === "playing" || timedOut) && (
          <div className="mb-4 rounded-lg border p-4" role="timer" aria-live="off">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted-foreground">Time left</span>
              <span className={`font-mono text-2xl font-bold tabular-nums ${
                remainingMs <= 5000 ? "text-red-600" : ""
              }`}>
                {Math.ceil(remainingMs / 1000)}s
              </span>
            </div>
            <progress
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full accent-primary"
              value={remainingMs}
              max={timeLimitMs}
              aria-label="Time left"
            />
          </div>
        )}

        {status === "playing" && checking && (
          <div role="status" className="mb-4 rounded-lg border p-4 text-sm text-muted-foreground">Checking your move…</div>
        )}

        {status === "playing" && !checking && (
          <div className="mb-4 rounded-lg border p-4">
            <p className="font-medium capitalize">{puzzle.sideToMove} to move</p>
            <p className="mt-1 text-xs text-muted-foreground">Click a piece or drag to move</p>
            {visibleThemes.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {visibleThemes.map((t) => (
                  <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">
                    {t.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {status === "solved" && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-4">
            <p className="font-semibold text-green-700">✓ Correct!</p>
            {practice && <p className="text-xs text-green-700">Practice: not recorded.</p>}
            {solutionText && <p className="mt-2 font-mono text-sm text-green-600">{solutionText}</p>}
          </div>
        )}

        {status === "failed" && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="font-semibold text-red-700">{timedOut ? "⏱ Time's up" : "✗ Not quite"}</p>
            {practice && <p className="text-xs text-red-700">Practice: not recorded.</p>}
            {solutionText && (
              <p className="mt-2 text-sm text-red-600">
                Best: <span className="font-mono">{solutionText}</span>
              </p>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          {status === "playing" && !checking && (
            <button onClick={handleHint}
              className={buttonVariants({ variant: "secondary", size: "md" })}>
              💡 Hint {hintsUsed > 0 && <span className="text-muted-foreground">({hintsUsed})</span>}
            </button>
          )}
          {status === "playing" && Object.keys(hintSquares).length > 0 && (
            <p className="text-xs text-muted-foreground" aria-live="polite">The highlighted piece is the one to move.</p>
          )}

          {status === "failed" && allowRetry && (
            <button onClick={() => handleRestart()}
              className={buttonVariants({ variant: "secondary", size: "md" })}>
              ↺ Try Again
            </button>
          )}
          {status === "failed" && !allowRetry && solution && (
            <button onClick={() => handleRestart(true)}
              className={buttonVariants({ variant: "secondary", size: "md" })}>
              ↺ Practice it again
            </button>
          )}

          {actions?.(status)}

          {/* Bridge to the source game, offered once the answer is out so it cannot spoil it. */}
          {status !== "playing" && puzzle.gameId && (
            <Link
              to={`/games/${puzzle.gameId}${puzzle.ply ? `?ply=${puzzle.ply}` : ""}`}
              className={cn(buttonVariants({ variant: "secondary", size: "md" }), "text-center")}
            >
              View original game{puzzle.ply ? ` at move ${Math.ceil(puzzle.ply / 2)}` : ""} →
            </Link>
          )}
        </div>

        {footer && <div className="mt-4 text-xs text-muted-foreground">{footer}</div>}
      </div>
    </div>

    {/* The coach opens once the attempt is recorded, so it cannot give the answer away. */}
    {attempted && status !== "playing" && (
      <CoachPanel
        context={{ puzzleId: puzzle.id }}
        subject={`This puzzle: ${puzzle.sideToMove} to move`}
        suggestions={[...COACH.PUZZLE_SUGGESTIONS]}
      />
    )}
    </div>
  );
}
