import { useCallback, useRef, useState } from "react";
import Board from "@/components/Board";
import EvalChart from "@/components/EvalChart";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useMoveNavigation } from "@/hooks/useMoveNavigation";
import { SAMPLE_GAME, SAMPLE_MOVES } from "@/lib/landingSamples";
import { SAMPLE_REVIEW } from "@/lib/brand";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const LIGHT = { backgroundColor: "#f0d9b5" };
const DARK = { backgroundColor: "#b58863" };
const BLUNDER_PLY = SAMPLE_MOVES.find((m) => m.classification === "blunder" && m.isMistake)?.ply ?? 1;

const CLASS_STYLE: Record<string, string> = {
  blunder: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  mistake: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  inaccuracy: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
};

function moveLabel(ply: number, san: string) {
  const n = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${n}. ${san}` : `${n}… ${san}`;
}

/**
 * Replay of the sample game: step through it, starting at the user's blunder. Static data only.
 * Arrow keys work once the replay has focus (click it or tab to it), so ↑/↓ still scroll the page.
 */
function Replay() {
  const [ply, setPly] = useState(BLUNDER_PLY);
  const scope = useRef<HTMLDivElement>(null);
  const last = SAMPLE_MOVES.length;
  useMoveNavigation(
    {
      prev: useCallback(() => setPly((p) => Math.max(0, p - 1)), []),
      next: useCallback(() => setPly((p) => Math.min(last, p + 1)), [last]),
      first: useCallback(() => setPly(0), []),
      last: useCallback(() => setPly(last), [last]),
    },
    scope,
  );
  const move = ply > 0 ? SAMPLE_MOVES[ply - 1] : null;
  const fen = move ? move.fenAfter : START_FEN;
  const cls = move?.isMistake ? move.classification : null;

  return (
    <div
      ref={scope}
      tabIndex={0}
      role="group"
      aria-label="Sample game replay. Use the arrow keys to step through the moves."
      className="space-y-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="mx-auto w-full max-w-[18rem]">
        <Board
          fen={fen}
          label="Replay of a sample game"
          options={{
            id: "landing-replay",
            boardOrientation: "black",
            allowDragging: false,
            darkSquareStyle: DARK,
            lightSquareStyle: LIGHT,
          }}
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={() => setPly((p) => Math.max(0, p - 1))}
          disabled={ply === 0}
          aria-label="Previous move"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          ←
        </button>
        <span className="flex items-center gap-2 font-medium" data-testid="replay-move">
          {move ? moveLabel(move.ply, move.san) : "Start"}
          {cls && <span className={`rounded px-1.5 py-0.5 text-xs ${CLASS_STYLE[cls] ?? ""}`}>{cls}</span>}
        </span>
        <button
          type="button"
          onClick={() => setPly((p) => Math.min(last, p + 1))}
          disabled={ply === last}
          aria-label="Next move"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          →
        </button>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm">
      <h3 className="mb-3 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Feature showcase: game replay, eval chart, and AI review, all from one sample game. */
export default function Showcase() {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Game replay">
        <Replay />
        <p className="mt-2 text-xs text-muted-foreground">
          {SAMPLE_GAME.white} ({SAMPLE_GAME.whiteElo}) vs {SAMPLE_GAME.black} ({SAMPLE_GAME.blackElo}). You played Black.
        </p>
      </Card>
      <Card title="Win-probability chart">
        <EvalChart moves={SAMPLE_MOVES} />
        <p className="mt-2 text-xs text-muted-foreground">
          Every move evaluated by Stockfish. Mistakes are judged at the {SAMPLE_GAME.ratingBand}–
          {SAMPLE_GAME.ratingBand + 399} rating band.
        </p>
      </Card>
      <Card title="AI review">
        <div className="space-y-3 text-sm">
          <p>{SAMPLE_REVIEW.summary}</p>
          <p className="rounded-lg bg-muted/60 p-2.5">
            <span className="font-medium">Key moment: </span>
            {SAMPLE_REVIEW.keyMoment}
          </p>
          <p>
            <span className="font-medium">Lesson: </span>
            {SAMPLE_REVIEW.lesson}
          </p>
          <p className="text-xs text-muted-foreground">
            Sample text. In the app a local model writes the review from the engine's facts, and the facts are
            checked before it is shown.
          </p>
        </div>
      </Card>
    </div>
  );
}
