import { lineToSan } from "@/lib/lines";
import { moveLabel } from "@/lib/moves";
import type { MoveWithEval } from "@/types/games";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const CLASSIFICATION_TEXT: Record<string, { label: string; className: string }> = {
  blunder: { label: "Blunder", className: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
  mistake: { label: "Mistake", className: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300" },
  inaccuracy: { label: "Inaccuracy", className: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300" },
  good: { label: "Good", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  best: { label: "Best", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  book: { label: "Book", className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
};

/** How many moves of the engine's line are shown. */
const LINE_SHOWN = 5;

interface Props {
  move: MoveWithEval;
  /** The position before the move: the engine's line starts there. */
  fenBefore: string;
  /** Whether the move is the player's own (the game's user colour). */
  isPlayers: boolean;
  /** Who played the move, when it is nobody's of this account (a master game, ADR 0024). */
  moverName?: string;
  showBest: boolean;
  onToggleBest: () => void;
  /** Offered whenever the engine's move was not played: replay the position and look for it. */
  onTryBetter?: () => void;
}

/**
 * The selected move next to the engine's view (Phase 10b, improvement 2.3): what was played, how
 * the winning chances moved, and the engine's best move and line in SAN.
 */
export default function MoveInsight({ move, fenBefore, isPlayers, moverName, showBest, onToggleBest, onTryBetter }: Props) {
  const line = lineToSan(fenBefore, move.pvUci ?? []);
  const best = line[0] ?? null;
  const playedBest = !!move.bestUci && line.length > 0 && best === move.san;
  const kind = move.classification ? CLASSIFICATION_TEXT[move.classification] : undefined;
  const who = moverName ? `${moverName}'s` : isPlayers ? "Your" : "Their";

  return (
    <div className="mt-3 rounded-lg border p-3 text-sm" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{moveLabel(move.ply, move.san)}</span>
        {kind && <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", kind.className)}>{kind.label}</span>}
      </div>

      {move.winPctBefore != null && move.winPctAfter != null && (
        <p className="mt-1 text-xs text-muted-foreground">
          {who} winning chances: {Math.round(move.winPctBefore)}% → {Math.round(move.winPctAfter)}%
        </p>
      )}

      {best && (
        <div className="mt-2 border-t pt-2">
          {playedBest ? (
            <p className="text-xs text-green-700 dark:text-green-400">This was the engine&apos;s top move.</p>
          ) : (
            <p className="text-xs">
              <span className="text-muted-foreground">Engine&apos;s best: </span>
              <span className="font-mono font-semibold">{best}</span>
            </p>
          )}
          {line.length > 1 && (
            <p className="mt-1 text-xs">
              <span className="text-muted-foreground">Engine line: </span>
              <span className="font-mono">{line.slice(0, LINE_SHOWN).join(" ")}</span>
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {!playedBest && (
              <Button variant="secondary" size="sm" onClick={onToggleBest} aria-pressed={showBest}>
                {showBest ? "Hide best move" : "Show best move"}
              </Button>
            )}
            {!playedBest && onTryBetter && (
              <Button variant="secondary" size="sm" onClick={onTryBetter}>Find a better move</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
