import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePreviewLine, useSaveLine } from "@/hooks/useRepertoire";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { moveLabel } from "@/lib/moves";
import { cn } from "@/lib/utils";
import type { LineMove, LineRequest } from "@/types/repertoire";

const STATUS_LABEL: Record<LineMove["status"], string> = {
  new: "new",
  existing: "already in",
  conflict: "conflicts",
  cut: "beyond your depth",
};

function MoveRow({ m }: { m: LineMove }) {
  const verdict = m.check?.verdict;
  return (
    <li className={cn("flex flex-wrap items-baseline gap-2 py-0.5 text-sm", m.status === "cut" && "text-muted-foreground line-through")}>
      <span className={cn("font-mono", m.by === "player" ? "font-semibold" : "text-muted-foreground")}>{moveLabel(m.ply, m.san)}</span>
      <span className="text-xs text-muted-foreground">{STATUS_LABEL[m.status]}</span>
      {m.status === "conflict" && m.conflictWith && <span className="text-xs text-red-700 dark:text-red-400">you play {m.conflictWith.san} here</span>}
      {verdict === "inaccuracy" && <span className="text-xs text-amber-700 dark:text-amber-400">?! inaccuracy, −{m.check!.loss.toFixed(1)}%</span>}
      {verdict === "mistake" && (
        <span className="text-xs text-red-700 dark:text-red-400">? mistake, −{m.check!.loss.toFixed(1)}% · best {m.check!.bestSan}</span>
      )}
    </li>
  );
}

/**
 * Checks a line with the engine (preview), shows each move's status and verdict, and saves it.
 * A mistake needs an explicit "Save it anyway"; a conflict must be removed in the tree first.
 */
export default function LinePreviewPanel({ request, onSaved, onCancel }: { request: LineRequest; onSaved?: () => void; onCancel?: () => void }) {
  const preview = usePreviewLine();
  const save = useSaveLine();
  const [accept, setAccept] = useState(false);
  const key = JSON.stringify(request);

  useEffect(() => {
    setAccept(false);
    save.reset();
    preview.mutate(request);
    // The request is compared by value; the mutation objects are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (preview.isPending || preview.isIdle) return <p className="animate-pulse text-sm text-muted-foreground">The engine is checking the line…</p>;
  if (preview.isError) {
    return (
      <div role="alert" className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not check the line: {preview.error.message}</p>
        <button type="button" onClick={() => preview.mutate(request)} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Try again</button>
      </div>
    );
  }
  const p = preview.data;
  const canSave = p.conflicts === 0 && p.added > 0 && (p.mistakes === 0 || accept);
  if (save.isSuccess) {
    return (
      <div role="status" className="rounded-lg border border-green-600 bg-green-50 p-4 text-sm dark:bg-green-950/30">
        <p className="font-medium">Saved {save.data.preview.added} {save.data.preview.added === 1 ? "move" : "moves"}.</p>
        <p className="mt-1 text-muted-foreground">Your new positions are due in the drill now.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/repertoire?tab=drill" className={buttonVariants({ size: "sm" })}>Drill them →</Link>
          {onSaved && <button type="button" onClick={onSaved} className={buttonVariants({ size: "sm", variant: "secondary" })}>Done</button>}
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-lg border p-4">
      <ol aria-label="Checked line">{p.moves.map((m) => <MoveRow key={m.ply} m={m} />)}</ol>
      {p.cutAt != null && (
        <p className="mt-2 text-xs text-muted-foreground">
          At your rating a line keeps {p.maxPlayerMoves} of your moves; the rest is cut. Learn it well first: depth comes later.
        </p>
      )}
      {p.conflicts > 0 && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          Your repertoire already plays another move in this position. Remove it in the tree first to change it.
        </p>
      )}
      {p.added === 0 && p.conflicts === 0 && <p className="mt-2 text-sm">Every move of this line is already in your repertoire.</p>}
      {p.mistakes > 0 && p.conflicts === 0 && (
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-1" />
          <span>The engine calls {p.mistakes === 1 ? "a move" : `${p.mistakes} moves`} of this line a mistake. Save it anyway, on purpose.</span>
        </label>
      )}
      {save.isError && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{save.error.message}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={!canSave || save.isPending} onClick={() => save.mutate({ ...request, acceptFlagged: accept })}
          className={buttonVariants({ size: "sm" })}>
          {save.isPending ? "Saving…" : `Add ${p.added} ${p.added === 1 ? "move" : "moves"}`}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className={buttonVariants({ size: "sm", variant: "ghost" })}>Cancel</button>}
        {p.engine && <span className="text-xs text-muted-foreground">Checked by {p.engine}.</span>}
      </div>
    </div>
  );
}
