import { useState } from "react";
import { Link } from "react-router-dom";
import LinePreviewPanel from "@/components/repertoire/LinePreviewPanel";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useDeviations, useMakeDue } from "@/hooks/useRepertoire";
import { moveLabel } from "@/lib/moves";
import { cn } from "@/lib/utils";
import type { Deviation, RepertoireColor } from "@/types/repertoire";

function DeviationCard({ d, color }: { d: Deviation; color: RepertoireColor }) {
  const due = useMakeDue();
  const [adding, setAdding] = useState(false);
  const mine = d.by === "player";
  const expected = d.expected.map((e) => e.san).join(", ");
  return (
    <li className="rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium",
          mine ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" : "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300")}>
          {mine ? "You left it" : "They left it"}
        </span>
        <span className="font-mono font-medium">{moveLabel(d.ply, d.playedSan)}</span>
        <span className="text-muted-foreground">instead of {expected}</span>
        <span className="ml-auto tabular-nums">−{d.costPoints.toFixed(2)} pts</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        vs {d.opponent ?? "?"}{d.playedAt && ` · ${new Date(d.playedAt).toLocaleDateString()}`}{d.timeClass && ` · ${d.timeClass}`}
        {!mine && d.winPctLoss != null && ` · your next move lost ${d.winPctLoss.toFixed(1)}%`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {mine ? (
          <button type="button" disabled={due.isPending || due.isSuccess} className={buttonVariants({ size: "sm" })}
            onClick={() => due.mutate({ color, positionKey: d.positionKey })}>
            {due.isSuccess ? "Due now in the drill" : "Drill this"}
          </button>
        ) : d.bestReplyUci ? (
          <button type="button" disabled={adding} className={buttonVariants({ size: "sm" })} onClick={() => setAdding(true)}>Add to repertoire</button>
        ) : null}
        <Link to={`/games/${d.gameId}?ply=${d.ply}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>See the game</Link>
        {due.isSuccess && <Link to="/repertoire?tab=drill" className={buttonVariants({ size: "sm", variant: "ghost" })}>Go to the drill →</Link>}
      </div>
      {due.isError && <p role="alert" className="mt-2 text-red-700 dark:text-red-400">{due.error.message}</p>}
      {adding && (
        <div className="mt-3">
          <LinePreviewPanel request={{ color, source: "deviation", gameId: d.gameId, ply: d.ply }} onCancel={() => setAdding(false)} />
        </div>
      )}
    </li>
  );
}

/** Where your recent games left the repertoire, and what it cost (ADR 0038 §4). */
export default function DeviationsTab({ color }: { color: RepertoireColor }) {
  const deviations = useDeviations(color);
  if (deviations.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Comparing your games with your repertoire…</p>;
  if (deviations.isError) {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not load the deviations: {deviations.error.message}</p>
        <button type="button" onClick={() => deviations.refetch()} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Try again</button>
      </div>
    );
  }
  const { deviations: list, gamesExamined, windowDays } = deviations.data;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        The first move of each of your analyzed games as {color} in the last {windowDays} days that left your repertoire
        ({gamesExamined} {gamesExamined === 1 ? "game" : "games"}), costliest first. The cost is in expected points.
      </p>
      {list.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm">
          {gamesExamined === 0
            ? <>No analyzed games as {color} in this window yet. <Link to="/games" className="underline underline-offset-2">Sync and analyze your games</Link>.</>
            : <>No deviations: your games followed your repertoire as far as it goes. <Link to="/repertoire?tab=tree" className="underline underline-offset-2">Extend it with another line</Link>.</>}
        </p>
      ) : (
        <ul className="space-y-3">{list.map((d) => <DeviationCard key={d.gameId} d={d} color={color} />)}</ul>
      )}
    </div>
  );
}
