import { useState } from "react";
import { Link } from "react-router-dom";
import { playFromRepertoire } from "@/lib/play";
import { childrenByPosition, SOURCE_LABEL, START_KEY } from "@/lib/repertoire";
import { moveLabel } from "@/lib/moves";
import { useRemoveMove } from "@/hooks/useRepertoire";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";
import type { Repertoire, RepertoireMove } from "@/types/repertoire";

/** Deeper than any line the band allows: a guard against repetition loops. */
const MAX_DEPTH = 40;

function Node({ move, children, depth, onRemove, removing }: {
  move: RepertoireMove;
  children: Map<string, RepertoireMove[]>;
  depth: number;
  onRemove: (m: RepertoireMove) => void;
  removing: boolean;
}) {
  const next = depth < MAX_DEPTH ? children.get(move.afterKey) ?? [] : [];
  const verdict = move.check?.verdict;
  return (
    <li>
      <div className="group flex flex-wrap items-center gap-2 py-0.5 text-sm">
        <span className={cn("font-mono", move.by === "player" ? "font-semibold" : "text-muted-foreground")}>
          {moveLabel(move.ply, move.san)}
        </span>
        {verdict === "inaccuracy" && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">?! −{move.check!.loss.toFixed(1)}%</span>}
        {verdict === "mistake" && (
          <span className="rounded bg-red-100 px-1.5 text-xs text-red-800 dark:bg-red-950/50 dark:text-red-300">
            ? mistake{move.flagged ? ", kept on purpose" : ""} · best {move.check!.bestSan}
          </span>
        )}
        <span className="hidden text-xs text-muted-foreground group-hover:inline">{SOURCE_LABEL[move.source]}</span>
        {move.by === "player" && (
          <Link to={playFromRepertoire(move.id)} className="ml-auto text-xs text-muted-foreground opacity-0 transition hover:text-foreground focus:opacity-100 group-hover:opacity-100">
            Play from here
          </Link>
        )}
        <button type="button" onClick={() => onRemove(move)} disabled={removing}
          aria-label={`Remove ${moveLabel(move.ply, move.san)} and what follows`}
          className={cn("text-xs text-muted-foreground opacity-0 transition hover:text-red-600 focus:opacity-100 group-hover:opacity-100",
            move.by !== "player" && "ml-auto")}>
          Remove
        </button>
      </div>
      {next.length > 0 && (
        <ul className="ml-4 border-l pl-3">
          {next.map((c) => <Node key={c.id} move={c} children={children} depth={depth + 1} onRemove={onRemove} removing={removing} />)}
        </ul>
      )}
    </li>
  );
}

/** The repertoire as a tree from the initial position: your moves in bold, prepared replies muted. */
export default function RepertoireTree({ repertoire }: { repertoire: Repertoire }) {
  const remove = useRemoveMove();
  const [confirming, setConfirming] = useState<RepertoireMove | null>(null);
  const children = childrenByPosition(repertoire.moves);
  const roots = children.get(START_KEY) ?? [];
  if (roots.length === 0) return null;
  return (
    <div>
      {confirming && (
        <div role="alertdialog" aria-label="Remove a move" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-red-300 p-3 text-sm">
          <span className="flex-1">Remove {moveLabel(confirming.ply, confirming.san)} and every move after it?</span>
          <button type="button" className={buttonVariants({ size: "sm", variant: "secondary" })} onClick={() => setConfirming(null)}>Keep it</button>
          <button type="button" className={buttonVariants({ size: "sm" })} disabled={remove.isPending}
            onClick={() => remove.mutate(confirming.id, { onSuccess: () => setConfirming(null) })}>
            Remove
          </button>
        </div>
      )}
      {remove.isError && <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-400">{remove.error.message}</p>}
      <ul aria-label="Repertoire tree">
        {roots.map((m) => <Node key={m.id} move={m} children={children} depth={0} onRemove={setConfirming} removing={remove.isPending} />)}
      </ul>
    </div>
  );
}
