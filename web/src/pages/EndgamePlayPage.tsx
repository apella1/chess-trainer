import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import { Chess, type Square } from "chess.js";
import Breadcrumbs from "@/components/Breadcrumbs";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { symbolPieces } from "@/components/chess-pieces";
import { useAttempt, usePlayMove, useResign, useStartAttempt } from "@/hooks/useEndgames";
import { useTheme } from "@/hooks/useTheme";
import { usePreferences } from "@/lib/preferences";
import { getBoardTheme } from "@/lib/theme";
import { GOAL_LABEL, endText, toUci } from "@/lib/endgames";
import { cn } from "@/lib/utils";
import type { Attempt } from "@/types/endgames";

/** The lesson page of a library key (`lib:<lesson>:<position>`), or null for a game position. */
function lessonOf(key: string): string | null {
  const [prefix, lesson] = key.split(":");
  return prefix === "lib" && lesson ? lesson : null;
}

function Board({ attempt, onMove, busy }: { attempt: Attempt; onMove: (uci: string, fenAfter: string) => void; busy: boolean }) {
  const { settings } = useTheme();
  const boardTheme = getBoardTheme(settings.boardThemeId);
  const pieces = settings.pieceStyleId === "symbol" ? symbolPieces : undefined;
  const { coordinates } = usePreferences();
  const [selected, setSelected] = useState<string | null>(null);
  const playing = attempt.status === "playing" && !busy;

  /** Play from→to if legal (a pawn reaching the last rank becomes a queen). */
  function tryMove(from: string, to: string): boolean {
    if (!playing) return false;
    const chess = new Chess(attempt.fen);
    try {
      const m = chess.move({ from, to, promotion: "q" });
      setSelected(null);
      onMove(toUci(m.from, m.to, m.promotion), chess.fen());
      return true;
    } catch {
      return false;
    }
  }

  const targets = selected && playing
    ? new Chess(attempt.fen).moves({ square: selected as Square, verbose: true }).map((m) => m.to)
    : [];
  const squareStyles: Record<string, React.CSSProperties> = {};
  if (selected) squareStyles[selected] = { backgroundColor: "rgba(255, 213, 79, 0.6)" };
  for (const sq of targets) {
    squareStyles[sq] = { background: "radial-gradient(circle, rgba(0,0,0,0.25) 28%, transparent 30%)", borderRadius: "50%" };
  }
  const last = attempt.moves[attempt.moves.length - 1];
  if (last) {
    squareStyles[last.uci.slice(0, 2)] ??= { backgroundColor: "rgba(155, 199, 0, 0.35)" };
    squareStyles[last.uci.slice(2, 4)] ??= { backgroundColor: "rgba(155, 199, 0, 0.45)" };
  }

  return (
    <Chessboard options={{
      position: attempt.fen,
      boardOrientation: attempt.playerColor,
      allowDragging: playing,
      darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
      lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
      ...(pieces ? { pieces } : {}),
      showNotation: coordinates,
      squareStyles,
      onPieceDrop: ({ sourceSquare, targetSquare }) => tryMove(sourceSquare, targetSquare ?? ""),
      onSquareClick: ({ square }) => {
        if (!playing) return;
        if (selected && targets.includes(square as Square)) {
          tryMove(selected, square);
          return;
        }
        const piece = new Chess(attempt.fen).get(square as Square);
        const own = piece && (piece.color === "w") === (attempt.playerColor === "white");
        setSelected(own ? square : null);
      },
    }} />
  );
}

function MoveList({ attempt }: { attempt: Attempt }) {
  if (attempt.moves.length === 0) return <p className="text-sm text-muted-foreground">No moves yet.</p>;
  return (
    <ol className="flex flex-wrap gap-x-2 gap-y-1 font-mono text-sm" aria-label="Moves">
      {attempt.moves.map((m, i) => (
        <li key={i} className={m.by === "engine" ? "text-muted-foreground" : undefined}>{m.san}</li>
      ))}
    </ol>
  );
}

function Playout({ attempt, onAgain, starting }: { attempt: Attempt; onAgain: () => void; starting: boolean }) {
  const move = usePlayMove(attempt.id);
  const resign = useResign(attempt.id);
  /** The position after the player's move, shown while the engine replies. */
  const [pending, setPending] = useState<Attempt | null>(null);
  const shown = pending ?? attempt;
  const ended = attempt.status !== "playing";
  const lastWinPct = [...attempt.moves].reverse().find((m) => m.by === "player")?.playerWinPct ?? null;
  const lesson = lessonOf(attempt.positionKey);

  function play(uci: string, fenAfter: string) {
    setPending({ ...attempt, fen: fenAfter });
    move.mutate(uci, { onSettled: () => setPending(null) });
  }

  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <div className="w-full md:max-w-[480px]">
        <Board attempt={shown} onMove={play} busy={move.isPending} />
      </div>
      <div className="flex-1 space-y-4 md:w-64">
        <div className="rounded-lg border p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Goal</p>
          <p className="font-semibold">{GOAL_LABEL[attempt.goal]}</p>
          <p className="mt-1 text-sm">{attempt.prompt}</p>
          <p className="mt-2 text-sm tabular-nums" aria-live="polite">
            Move {Math.min(attempt.playerMoves + (ended ? 0 : 1), attempt.moveLimit)} of {attempt.moveLimit}
            {lastWinPct != null && <span className="text-muted-foreground"> · engine: {Math.round(lastWinPct)}% for you</span>}
          </p>
          {move.isPending && <p className="mt-1 animate-pulse text-sm text-muted-foreground">The engine is thinking…</p>}
          {move.isError && <p role="alert" className="mt-2 text-sm text-red-600">{move.error.message}</p>}
        </div>

        {ended && (
          <div role="status" className={cn("rounded-lg border p-4",
            attempt.status === "success" ? "border-green-600 bg-green-50 dark:bg-green-950/30" : "border-amber-500 bg-amber-50 dark:bg-amber-950/30")}>
            <p className="font-semibold">{attempt.status === "success" ? "Success" : "Not this time"}</p>
            <p className="mt-1 text-sm">{endText(attempt)}</p>
            {attempt.progress && (
              <p className="mt-1 text-xs text-muted-foreground">
                {attempt.status === "success"
                  ? `It comes back ${new Date(attempt.progress.dueAt).toLocaleDateString()} to keep it fresh.`
                  : "It stays due today: try it again now or later."}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={onAgain} disabled={starting} className={buttonVariants({ size: "sm" })}>Try again</button>
              {lesson && <Link to={`/training/endgames/${lesson}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>Back to the lesson</Link>}
              {attempt.gameId && (
                <Link to={`/games/${attempt.gameId}?ply=${attempt.ply ?? ""}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>
                  Back to the game
                </Link>
              )}
              <Link to="/training?tab=endgames" className={buttonVariants({ size: "sm", variant: "ghost" })}>More endgames →</Link>
            </div>
          </div>
        )}

        <div>
          <h2 className="mb-1 text-sm font-semibold">Moves</h2>
          <MoveList attempt={attempt} />
        </div>

        {!ended && (
          <button type="button" onClick={() => resign.mutate()} disabled={resign.isPending || move.isPending}
            className={buttonVariants({ size: "sm", variant: "ghost" })}>
            Resign
          </button>
        )}
        {attempt.engine && <p className="text-xs text-muted-foreground">Against {attempt.engine}, depth {attempt.depth}.</p>}
      </div>
    </div>
  );
}

/** Play an endgame position out against the engine (ADR 0037): `?key=…`, then `&attempt=…` once started. */
export default function EndgamePlayPage() {
  const [params, setParams] = useSearchParams();
  const key = params.get("key") ?? "";
  const attemptId = params.get("attempt");
  const attempt = useAttempt(attemptId);
  const start = useStartAttempt();
  const lesson = lessonOf(key);

  function begin() {
    start.mutate(key, { onSuccess: (a) => setParams({ key, attempt: a.id }, { replace: true }) });
  }

  const crumbs = [
    { label: "Training", to: "/training" },
    { label: "Endgames", to: "/training?tab=endgames" },
    ...(lesson ? [{ label: "Lesson", to: `/training/endgames/${lesson}` }] : []),
    { label: attempt.data?.title ?? "Play it out" },
  ];

  let body;
  if (!key) {
    body = (
      <p className="text-sm">
        No position chosen. <Link to="/training?tab=endgames" className="underline underline-offset-2">Pick one from the endgames</Link>.
      </p>
    );
  } else if (!attemptId) {
    body = (
      <div className="rounded-lg border p-6">
        <p className="text-sm">
          You play this position out against the engine at full strength. The play-out ends when you reach the goal, when the
          engine no longer sees it for you, or at the move limit.
        </p>
        <button type="button" onClick={begin} disabled={start.isPending} className={cn(buttonVariants(), "mt-4")}>
          {start.isPending ? "Setting up…" : "Start"}
        </button>
        {start.isError && <p role="alert" className="mt-2 text-sm text-red-600">{start.error.message}</p>}
      </div>
    );
  } else if (attempt.isPending) {
    body = <p className="animate-pulse text-sm text-muted-foreground">Loading the play-out…</p>;
  } else if (attempt.isError) {
    body = (
      <div className="text-sm">
        <p className="font-medium">Could not load the play-out: {attempt.error.message}</p>
        <button type="button" onClick={begin} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Start it again</button>
      </div>
    );
  } else {
    body = <Playout key={attempt.data.id} attempt={attempt.data} onAgain={begin} starting={start.isPending} />;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <Breadcrumbs items={crumbs} />
      <h1 className="mb-4 text-2xl font-bold">{attempt.data?.title ?? "Play it out"}</h1>
      {body}
    </div>
  );
}
