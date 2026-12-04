import { Link, useSearchParams } from "react-router-dom";
import PageShell from "@/components/PageShell";
import RepertoireTree from "@/components/RepertoireTree";
import AddLine from "@/components/repertoire/AddLine";
import DeviationsTab from "@/components/repertoire/DeviationsTab";
import DrillTab from "@/components/repertoire/DrillTab";
import LinePreviewPanel from "@/components/repertoire/LinePreviewPanel";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useRepertoire } from "@/hooks/useRepertoire";
import { COLOR_LABEL, REPERTOIRE_TABS, type RepertoireTab } from "@/lib/repertoire";
import { cn } from "@/lib/utils";
import type { LineRequest, RepertoireColor } from "@/types/repertoire";

/** A line handed over by another page: `?add=game|explorer&game=<id>&ply=<n>`. */
function handedOver(params: URLSearchParams, color: RepertoireColor): LineRequest | null {
  const add = params.get("add");
  const gameId = params.get("game");
  const ply = Number(params.get("ply"));
  if ((add !== "game" && add !== "explorer") || !gameId || !Number.isInteger(ply) || ply < 1) return null;
  return { color, source: add, gameId, ply };
}

function TreeTab({ color, handed, onHandledOver }: { color: RepertoireColor; handed: LineRequest | null; onHandledOver: () => void }) {
  const repertoire = useRepertoire(color);
  if (repertoire.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading your repertoire…</p>;
  if (repertoire.isError) {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not load your repertoire: {repertoire.error.message}</p>
        <button type="button" onClick={() => repertoire.refetch()} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Try again</button>
      </div>
    );
  }
  const r = repertoire.data;
  return (
    <div className="space-y-6">
      {handed && (
        <section aria-labelledby="handed-line" className="space-y-2">
          <h3 id="handed-line" className="font-semibold">{handed.source === "explorer" ? "The better move, from the explorer" : "A line from your game"}</h3>
          <LinePreviewPanel request={handed} onSaved={onHandledOver} onCancel={onHandledOver} />
        </section>
      )}
      <p className="text-sm text-muted-foreground">
        {r.positions} {r.positions === 1 ? "position" : "positions"} as {color}
        {r.due > 0 && <> · <Link to="/repertoire?tab=drill" className="underline underline-offset-2">{r.due} due in the drill</Link></>}
        {" "}· lines keep up to {r.maxPlayerMoves} of your moves{r.rating != null ? ` at ${r.rating}` : ""}.
      </p>
      {r.moves.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm">
          No lines as {color} yet. Start with one line from a course below; the engine checks each of your moves before it is saved.
        </p>
      ) : (
        <RepertoireTree repertoire={r} />
      )}
      <AddLine color={color} />
    </div>
  );
}

/** The opening repertoire (ADR 0038): the tree, the drill, and deviations in your games. */
export default function RepertoirePage() {
  const [params, setParams] = useSearchParams();
  const tab: RepertoireTab = REPERTOIRE_TABS.some((t) => t.id === params.get("tab")) ? (params.get("tab") as RepertoireTab) : "tree";
  const color: RepertoireColor = params.get("color") === "black" ? "black" : "white";
  const handed = handedOver(params, color);

  const go = (next: { tab?: RepertoireTab; color?: RepertoireColor }) =>
    setParams({ tab: next.tab ?? tab, color: next.color ?? color }, { replace: true });

  return (
    <PageShell title="Repertoire">
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        A small set of openings you know well: one move of yours in each position, the replies you expect, drilled until they
        are automatic.
      </p>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div role="tablist" aria-label="Repertoire" className="flex gap-1">
          {REPERTOIRE_TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => go({ tab: t.id })}
              className={buttonVariants({ size: "sm", variant: tab === t.id ? "primary" : "ghost" })}>
              {t.label}
            </button>
          ))}
        </div>
        {tab !== "drill" && (
          <div role="group" aria-label="Colour" className="flex gap-1">
            {(["white", "black"] as const).map((c) => (
              <button key={c} type="button" aria-pressed={color === c} onClick={() => go({ color: c })}
                className={buttonVariants({ size: "sm", variant: color === c ? "secondary" : "ghost" })}>
                {COLOR_LABEL[c]}
              </button>
            ))}
          </div>
        )}
      </div>
      {tab === "tree" && <TreeTab key={color} color={color} handed={handed} onHandledOver={() => go({})} />}
      {tab === "drill" && <DrillTab />}
      {tab === "deviations" && <DeviationsTab key={color} color={color} />}
    </PageShell>
  );
}
