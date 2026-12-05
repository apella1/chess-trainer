import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import MoveBoard from "@/components/MoveBoard";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useAnswerThreat, usePracticeGame, usePracticeMove, useResignPractice } from "@/hooks/usePlay";
import { END_REASON, RESULT_LABEL, clockAnnouncement, formatClock, liveClockMs, opponentToMove } from "@/lib/play";
import { cn } from "@/lib/utils";
import type { PracticeGame } from "@/types/play";

/** How often the shown clocks tick (display only; the server keeps the time). */
const TICK_MS = 100;

function Clock({ label, ms, running }: { label: string; ms: number; running: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between rounded-md border px-3 py-2", running && "border-primary bg-primary/5",
      ms < 30_000 && running && "border-red-500 bg-red-50 dark:bg-red-950/30")}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span role="timer" aria-live="off" className="font-mono text-xl tabular-nums" aria-label={`${label} clock`}>{formatClock(ms)}</span>
    </div>
  );
}

function MoveList({ game }: { game: PracticeGame }) {
  if (game.moves.length === 0) return <p className="text-sm text-muted-foreground">No moves yet.</p>;
  return (
    <ol aria-label="Moves" className="flex max-h-48 flex-wrap gap-x-2 gap-y-1 overflow-y-auto font-mono text-sm">
      {game.moves.map((m, i) => (
        <li key={i} className={cn(m.by === "book" && "text-muted-foreground italic", m.by === "engine" && "text-muted-foreground")}>{m.san}</li>
      ))}
    </ol>
  );
}

function GameOver({ game }: { game: PracticeGame }) {
  const analyzed = game.analysisStatus === "done";
  return (
    <div role="status" className={cn("rounded-lg border p-4",
      game.result === "win" ? "border-green-600 bg-green-50 dark:bg-green-950/30" : game.result === "loss" ? "border-amber-500 bg-amber-50 dark:bg-amber-950/30" : "")}>
      <p className="font-semibold">{game.result ? RESULT_LABEL[game.result] : "Game over"} {game.endReason ? END_REASON[game.endReason] ?? game.endReason : ""}</p>
      {game.blunderCheck && <p className="mt-1 text-sm">Blunder check: {game.score.correct} of {game.score.asked} threats named.</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        {analyzed ? "The engine has analyzed the game." : "The engine is analyzing the game…"} Practice games never count in your rated statistics.
      </p>
      {game.gameId && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to={`/games/${game.gameId}?self=1`} className={buttonVariants({ size: "sm" })}>Review it yourself →</Link>
          <Link to={`/games/${game.gameId}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>See the analysis</Link>
        </div>
      )}
    </div>
  );
}

function Question({ onNone, pending, error }: { onNone: () => void; pending: boolean; error: string | null }) {
  return (
    <div role="group" aria-label="Blunder check" className="rounded-lg border border-sky-500 bg-sky-50 p-4 text-sm dark:bg-sky-950/30">
      <p className="font-semibold">Blunder check: what does your opponent threaten?</p>
      <p className="mt-1">Play the threatening move with your opponent's pieces on the board, or say there is none. Your clock is running.</p>
      <button type="button" disabled={pending} onClick={onNone} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>
        No direct threat
      </button>
      {error && <p role="alert" className="mt-2 text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

/** A practice game: board, clocks, moves, the blunder check, and the end (ADR 0039). */
export default function PracticeGameView({ id, onNewGame }: { id: string; onNewGame: () => void }) {
  const query = usePracticeGame(id);
  const move = usePracticeMove(id);
  const resign = useResignPractice(id);
  const answer = useAnswerThreat(id);
  const [pendingFen, setPendingFen] = useState<string | null>(null);
  const [lastAnswer, setLastAnswer] = useState<{ correct: boolean; expectedSan: string | null } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const game = query.data;
  const playing = game?.status === "playing";

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [playing]);

  const playerMs = game ? liveClockMs(game, "player", now) : 0;
  const flagFell = playing && game?.turn === "player" && playerMs <= 0;

  // Low time is announced at 60, 30 and 10 seconds, never on every tick (ADR 0042 §4).
  const [clockNews, setClockNews] = useState("");
  const lastPlayerMs = useRef(playerMs);
  useEffect(() => {
    const news = playing ? clockAnnouncement(lastPlayerMs.current, playerMs) : null;
    lastPlayerMs.current = playerMs;
    if (news) setClockNews(news);
  }, [playerMs, playing]);
  const { refetch } = query;
  useEffect(() => {
    // The server ends the game on the next read once the time is up.
    if (flagFell) refetch();
  }, [flagFell, refetch]);

  if (query.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading the game…</p>;
  if (query.isError) {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not load the game: {query.error.message}</p>
        <button type="button" onClick={() => query.refetch()} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Try again</button>
      </div>
    );
  }
  const g = query.data;
  const naming = g.status === "playing" && g.question;
  const canMove = g.status === "playing" && g.turn === "player" && !g.question && !move.isPending;
  const boardFen = naming ? opponentToMove(g.fen) : pendingFen ?? g.fen;
  const engineMs = liveClockMs(g, "engine", now);
  const opponent = g.opponent ?? `Level ${g.level}`;

  function name(uci: string | null) {
    answer.mutate(uci, { onSuccess: (a) => setLastAnswer({ correct: a.correct, expectedSan: a.expectedSan }) });
  }

  function onBoardMove(m: { uci: string; fenAfter: string }) {
    if (naming) {
      name(m.uci);
      return;
    }
    setLastAnswer(null);
    setPendingFen(m.fenAfter);
    move.mutate(m.uci, { onSettled: () => setPendingFen(null) });
  }

  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <div className="w-full md:max-w-[480px]">
        <MoveBoard fen={boardFen} orientation={g.playerColor} label={naming ? "Your opponent's pieces: play the threat" : "Practice game"} onMove={onBoardMove} disabled={!(canMove || (naming && !answer.isPending))} />
      </div>
      <div className="flex-1 space-y-3 md:w-72">
        <Clock label={opponent} ms={engineMs} running={g.turn === "engine" || move.isPending} />
        <Clock label="You" ms={playerMs} running={g.turn === "player" && !move.isPending} />
        <p aria-live="polite" className="sr-only">{clockNews}</p>
        <p className="text-xs text-muted-foreground">
          {g.timeControl.label} · level {g.level} · you play {g.playerColor}
        </p>
        {move.isPending && <p className="animate-pulse text-sm text-muted-foreground">Your opponent is thinking…</p>}
        {move.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{move.error.message}</p>}
        {naming && <Question onNone={() => name(null)} pending={answer.isPending} error={answer.isError ? answer.error.message : null} />}
        {lastAnswer && !naming && (
          <p role="status" className={cn("text-sm", lastAnswer.correct ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400")}>
            {lastAnswer.correct
              ? lastAnswer.expectedSan ? `Right: ${lastAnswer.expectedSan} was the threat.` : "Right: no direct threat."
              : lastAnswer.expectedSan ? `The threat was ${lastAnswer.expectedSan}.` : "There was no direct threat."}
          </p>
        )}
        {g.status !== "playing" && <GameOver game={g} />}
        <div>
          <h3 className="mb-1 text-sm font-semibold">Moves</h3>
          <MoveList game={g} />
        </div>
        <div className="flex flex-wrap gap-2">
          {g.status === "playing" ? (
            <button type="button" disabled={resign.isPending || move.isPending} onClick={() => resign.mutate()}
              className={buttonVariants({ size: "sm", variant: "ghost" })}>
              Resign
            </button>
          ) : (
            <button type="button" onClick={onNewGame} className={buttonVariants({ size: "sm", variant: "secondary" })}>New game</button>
          )}
        </div>
        {resign.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{resign.error.message}</p>}
      </div>
    </div>
  );
}
