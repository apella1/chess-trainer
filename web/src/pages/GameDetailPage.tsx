import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import { Chess } from "chess.js";
import { fetchGame } from "@/api/games";
import { useTheme } from "@/hooks/useTheme";
import { getBoardTheme } from "@/lib/theme";
import { symbolPieces } from "@/components/chess-pieces";
import ThemeSelector from "@/components/ThemeSelector";
import EvalChart from "@/components/EvalChart";
import ReviewPanel from "@/components/ReviewPanel";
import { useMoveNavigation } from "@/hooks/useMoveNavigation";
import { useRequestReview } from "@/hooks/useReviewRequests";
import Breadcrumbs from "@/components/Breadcrumbs";
import { usePreferences } from "@/lib/preferences";
import type { MoveWithEval } from "@/types/games";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

const CLASSIFICATION_STYLES: Record<string, { bg: string; label: string }> = {
  blunder:     { bg: "bg-red-500",    label: "??" },
  mistake:     { bg: "bg-orange-500", label: "?" },
  inaccuracy:  { bg: "bg-yellow-500", label: "?!" },
  good:        { bg: "bg-green-700",  label: "" },
  best:        { bg: "bg-green-500",  label: "★" },
  book:        { bg: "bg-slate-400",  label: "" },
};

function MoveBadge({ classification }: { classification: string | null }) {
  if (!classification) return null;
  const style = CLASSIFICATION_STYLES[classification];
  if (!style || !style.label) return null;
  return (
    <span className={`ml-1 inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold text-white ${style.bg}`}>
      {style.label}
    </span>
  );
}

/** A ?ply= value as a move index (0 = the start position). */
function plyParam(value: string | null): number {
  return Math.max(0, Math.floor(Number(value)) || 0);
}

export default function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  // The move being viewed lives in the URL (?ply=N), so links (a puzzle's "View original game",
  // the breadcrumb) and the board always agree. Stepping through moves replaces the history entry.
  const requestedMove = plyParam(searchParams.get("ply"));
  // setSearchParams hands its updater the URL of the last render, so key presses that arrive
  // before a re-render would each step from the same move. The ref holds the latest request.
  const latestMove = useRef(requestedMove);
  useEffect(() => {
    latestMove.current = requestedMove;
  }, [requestedMove]);
  const setCurrentMove = useCallback((next: number | ((move: number) => number)) => {
    const move = typeof next === "function" ? next(latestMove.current) : next;
    latestMove.current = move;
    setSearchParams(new URLSearchParams(move > 0 ? { ply: String(move) } : {}), { replace: true });
  }, [setSearchParams]);
  const { coordinates } = usePreferences();
  const { mutate: requestGameReview } = useRequestReview(id ?? "");

  const gameQuery = useQuery({
    queryKey: ["game", id],
    queryFn: () => fetchGame(id!),
    enabled: !!id,
  });

  const { settings } = useTheme();
  const boardTheme = getBoardTheme(settings.boardThemeId);
  const pieces = settings.pieceStyleId === "symbol" ? symbolPieces : undefined;

  const game = gameQuery.data;
  const loading = gameQuery.isLoading;
  const error = gameQuery.isError;

  // Parse PGN for board positions (used when no engine analysis is available)
  const positionsFromPgn = useMemo(() => {
    if (!game?.pgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history({ verbose: true });
      const fens: string[] = [new Chess().fen()];
      const replay = new Chess();
      for (const move of history) {
        replay.move(move);
        fens.push(replay.fen());
      }
      return fens;
    } catch {
      return [];
    }
  }, [game?.pgn]);

  // Use engine analysis FENs if available, otherwise fall back to PGN parsing
  const hasAnalysis = game?.analysisStatus === "done" && (game.moves?.length ?? 0) > 0;
  const positions = hasAnalysis
    ? [new Chess().fen(), ...game!.moves.map((m) => m.fenAfter)]
    : positionsFromPgn;

  // Move pairs for the move list
  const movePairs: { num: number; white?: MoveWithEval; black?: MoveWithEval }[] = useMemo(() => {
    if (hasAnalysis) {
      const moves = game!.moves;
      const pairs: { num: number; white?: MoveWithEval; black?: MoveWithEval }[] = [];
      for (let i = 0; i < moves.length; i += 2) {
        pairs.push({
          num: Math.floor(i / 2) + 1,
          white: moves[i],
          black: moves[i + 1],
        });
      }
      return pairs;
    }
    // Fallback: parse from PGN and wrap as minimal MoveWithEval
    if (!game?.pgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history();
      const pairs: { num: number; white?: MoveWithEval; black?: MoveWithEval }[] = [];
      for (let i = 0; i < history.length; i += 2) {
        pairs.push({
          num: Math.floor(i / 2) + 1,
          white: history[i] ? { ply: i + 1, color: "white", san: history[i], fenAfter: "", classification: null, winPctBefore: null, winPctAfter: null, winPctLoss: null, bestUci: null, isMistake: false } : undefined,
          black: history[i + 1] ? { ply: i + 2, color: "black", san: history[i + 1], fenAfter: "", classification: null, winPctBefore: null, winPctAfter: null, winPctLoss: null, bestUci: null, isMistake: false } : undefined,
        });
      }
      return pairs;
    } catch {
      return [];
    }
  }, [game, hasAnalysis]);

  // ←/→ previous/next move, ↑/↓ first/last (S7, item 1.2). Hooks run before the early returns;
  // with no moves loaded yet, the keys do nothing, so a ?ply= link is never reset while loading.
  const totalMoves = Math.max(0, positions.length - 1);
  const goFirst = useCallback(() => { if (totalMoves > 0) setCurrentMove(0); }, [setCurrentMove, totalMoves]);
  const goPrev = useCallback(() => {
    if (totalMoves > 0) setCurrentMove((m) => Math.max(0, Math.min(totalMoves, m) - 1));
  }, [setCurrentMove, totalMoves]);
  const goNext = useCallback(() => {
    if (totalMoves > 0) setCurrentMove((m) => Math.min(totalMoves, m + 1));
  }, [setCurrentMove, totalMoves]);
  const goLast = useCallback(() => { if (totalMoves > 0) setCurrentMove(totalMoves); }, [setCurrentMove, totalMoves]);
  useMoveNavigation({ prev: goPrev, next: goNext, first: goFirst, last: goLast });

  if (loading) return <div className="p-8 text-sm text-muted-foreground">Loading game…</div>;
  if (error) return <div className="p-8 text-sm text-red-600">Error loading game.</div>;
  if (!game) return null;

  const currentMove = Math.min(requestedMove, totalMoves);
  const currentFen = positions[currentMove] ?? positions[0];
  const currentMoveData = hasAnalysis ? game.moves[currentMove - 1] : null;

  const userMistakes = hasAnalysis ? game.moves.filter((m) => m.isMistake && m.color === game.userColor).length : 0;

  const resultIcon = game.result === "win" ? "🏆" : game.result === "loss" ? "💀" : "🤝";
  const resultLabel = game.result === "win" ? "Won" : game.result === "loss" ? "Lost" : "Draw";

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <Breadcrumbs items={[
        { label: "Games", to: "/games" },
        { label: `vs ${game.oppUsername ?? "Unknown"}`, to: `/games/${game.id}` },
        ...(currentMove > 0 ? [{ label: `Move ${Math.ceil(currentMove / 2)}${currentMove % 2 === 0 ? "…" : ""}` }] : []),
      ]} />

      {/* Game info header */}
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">{resultIcon}</span>
          <span className="font-semibold">{resultLabel}</span>
          <span className="text-muted-foreground">{game.userColor === "white" ? "as White" : "as Black"}</span>
        </div>
        <span className="text-muted-foreground">vs</span>
        <span className="font-medium">{game.oppUsername ?? "Unknown"}</span>
        <span className="text-sm text-muted-foreground">{game.userRating ?? "?"} vs {game.oppRating ?? "?"}</span>
        <span className="text-sm text-muted-foreground">
          {game.playedAt ? new Date(game.playedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"}
        </span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">{game.timeClass ?? "—"}</span>
        {hasAnalysis && (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700">Analyzed</span>
        )}
      </div>

      {game.openingName && (
        <p className="mb-4 text-sm text-muted-foreground">{game.eco ? `[${game.eco}] ` : ""}{game.openingName}</p>
      )}
      {game.termination && <p className="mb-4 text-xs text-muted-foreground">{game.termination}</p>}

      {/* Bridge: Game → train this game's mistakes */}
      {hasAnalysis && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          {userMistakes > 0 ? (
            <>
              <span>
                You made <span className="font-semibold">{userMistakes}</span> mistake{userMistakes === 1 ? "" : "s"} in this game.
              </span>
              <Link
                to={`/sessions?game=${game.id}`}
                // Ask for the review too, so it is ready after practice (ADR 0020). Fire and forget:
                // navigation never waits on it, and repeats return the same request.
                onClick={() => requestGameReview()}
                className={cn(buttonVariants({ size: "md" }), "ml-auto")}
              >
                🎯 Train this game&apos;s mistakes
              </Link>
            </>
          ) : (
            <>
              <span className="text-muted-foreground">No mistakes to train in this game.</span>
              <Link to="/sessions" className={cn(buttonVariants({ variant: "secondary", size: "md" }), "ml-auto")}>
                Go to today&apos;s session →
              </Link>
            </>
          )}
        </div>
      )}

      <div className="flex flex-col gap-6 md:flex-row">
        {/* Board column */}
        <div className="flex-1">
          <div className="mx-auto max-w-md">
            <Chessboard options={{
              position: currentFen,
              boardOrientation: game.userColor === "black" ? "black" : "white",
              allowDragging: false,
              showNotation: coordinates,
              darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
              lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
              ...(pieces ? { pieces } : {}),
            }} />

            {/* Navigation: also ←/→ and ↑/↓ (useMoveNavigation) */}
            <div className="mt-3 flex items-center justify-center gap-1">
              {[
                { label: "First move", key: "↑", icon: "⏮", onClick: goFirst, disabled: currentMove === 0 },
                { label: "Previous move", key: "←", icon: "◀", onClick: goPrev, disabled: currentMove === 0 },
              ].map((b) => (
                <button key={b.label} onClick={b.onClick} disabled={b.disabled} aria-label={b.label} title={`${b.label} (${b.key})`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}>{b.icon}</button>
              ))}
              <span className="min-w-16 text-center text-sm tabular-nums text-muted-foreground">{currentMove} / {totalMoves}</span>
              {[
                { label: "Next move", key: "→", icon: "▶", onClick: goNext, disabled: currentMove === totalMoves },
                { label: "Last move", key: "↓", icon: "⏭", onClick: goLast, disabled: currentMove === totalMoves },
              ].map((b) => (
                <button key={b.label} onClick={b.onClick} disabled={b.disabled} aria-label={b.label} title={`${b.label} (${b.key})`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}>{b.icon}</button>
              ))}
            </div>
            <p className="mt-1 text-center text-xs text-muted-foreground">Use ← → to step through moves, ↑ ↓ for the first and last.</p>

            {/* Current move info (from engine) */}
            {currentMoveData && (
              <div className="mt-3 rounded-lg border px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{currentMoveData.ply}. {currentMoveData.san}</span>
                  <MoveBadge classification={currentMoveData.classification} />
                </div>
                {currentMoveData.classification && currentMoveData.classification !== "best" && currentMoveData.classification !== "good" && currentMoveData.classification !== "book" && (
                  <p className="mt-1 text-muted-foreground">
                    Best: <span className="font-mono">{currentMoveData.bestUci}</span> · Loss: {currentMoveData.winPctLoss?.toFixed(1)}%
                  </p>
                )}
              </div>
            )}

            {/* Theme selector */}
            <div className="mt-4 flex justify-center border-t pt-3">
              <ThemeSelector />
            </div>
          </div>
        </div>

        {/* Right column: eval chart + move list + review */}
        <div className="md:w-72">
          {/* Eval chart (only when analysis is done) */}
          {hasAnalysis && <EvalChart moves={game.moves} />}

          {/* Move list */}
          <h2 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Moves</h2>
          <div className="max-h-[50vh] overflow-y-auto rounded-lg border">
            {hasAnalysis ? (
              movePairs.map((pair) => {
                const whiteIdx = pair.white?.ply ?? 0;
                const blackIdx = pair.black?.ply ?? 0;
                return (
                  <div key={pair.num} className="flex border-b last:border-0">
                    <span className="w-8 py-1.5 px-2 text-xs text-muted-foreground">{pair.num}.</span>
                    <button
                      onClick={() => setCurrentMove(whiteIdx)}
                      className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${
                        currentMove === whiteIdx ? "bg-primary/10 font-medium" : ""
                      } ${pair.white?.isMistake ? "text-red-600" : ""}`}
                    >
                      {pair.white?.san}{pair.white && <MoveBadge classification={pair.white.classification} />}
                    </button>
                    <button
                      onClick={() => pair.black && setCurrentMove(blackIdx)}
                      className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${
                        currentMove === blackIdx ? "bg-primary/10 font-medium" : ""
                      } ${pair.black?.isMistake ? "text-red-600" : ""}`}
                    >
                      {pair.black?.san}{pair.black && <MoveBadge classification={pair.black.classification} />}
                    </button>
                  </div>
                );
              })
            ) : (
              movePairs.map((pair) => (
                <div key={pair.num} className="flex border-b last:border-0">
                  <span className="w-8 py-1.5 px-2 text-xs text-muted-foreground">{pair.num}.</span>
                  <button onClick={() => setCurrentMove((pair.num - 1) * 2 + 1)}
                    className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${currentMove === (pair.num - 1) * 2 + 1 ? "bg-primary/10 font-medium" : ""}`}>
                    {pair.white?.san ?? ""}
                  </button>
                  <button onClick={() => pair.black && setCurrentMove((pair.num - 1) * 2 + 2)}
                    className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${currentMove === (pair.num - 1) * 2 + 2 ? "bg-primary/10 font-medium" : ""}`}>
                    {pair.black?.san ?? ""}
                  </button>
                </div>
              ))
            )}
          </div>

          {/* AI Review Panel */}
          {id && (
            <div className="mt-6">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                AI Review
              </h2>
              <ReviewPanel key={id} gameId={id} analysisStatus={game.analysisStatus} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
