import { useState } from "react";
import { Link } from "react-router-dom";
import MoveBoard from "@/components/MoveBoard";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useAnswerDrill, useDrill } from "@/hooks/useRepertoire";
import { COLOR_LABEL, movetext, pathSan } from "@/lib/repertoire";
import { cn } from "@/lib/utils";
import type { DrillAnswer, DrillItem } from "@/types/repertoire";

function Question({ item, onNext, last }: { item: DrillItem; onNext: () => void; last: boolean }) {
  const answer = useAnswerDrill();
  const [result, setResult] = useState<{ san: string; answer: DrillAnswer } | null>(null);
  const before = pathSan(item.path);
  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <div className="w-full md:max-w-[440px]">
        <MoveBoard fen={item.fen} orientation={item.color} label="Repertoire drill" disabled={result != null || answer.isPending}
          onMove={(m) => answer.mutate({ color: item.color, positionKey: item.positionKey, uci: m.uci },
            { onSuccess: (a) => setResult({ san: m.san, answer: a }) })} />
      </div>
      <div className="flex-1 space-y-3 text-sm">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{COLOR_LABEL[item.color]} · box {item.box}</p>
        <p className="font-mono">{before.length > 0 ? movetext(before) : "The initial position"}</p>
        <p className="font-medium">What do you play here?</p>
        {answer.isError && <p role="alert" className="text-red-700 dark:text-red-400">{answer.error.message}</p>}
        {result && (
          <div role="status" className={cn("rounded-lg border p-4",
            result.answer.correct ? "border-green-600 bg-green-50 dark:bg-green-950/30" : "border-amber-500 bg-amber-50 dark:bg-amber-950/30")}>
            <p className="font-semibold">
              {result.answer.correct ? `Right: ${result.answer.expectedSan}` : `Your repertoire plays ${result.answer.expectedSan}, not ${result.san}`}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {result.answer.correct
                ? `It comes back ${new Date(result.answer.progress.dueAt).toLocaleDateString()}.`
                : "It comes back tomorrow."}
            </p>
            {result.answer.plan && (
              <div className="mt-3 border-t pt-3">
                <p className="font-medium">The plan: {result.answer.plan.stepTitle}</p>
                <p className="mt-1">{result.answer.plan.text}</p>
                <Link to={`/training/courses/${result.answer.plan.courseId}`} className="mt-1 inline-block text-xs underline underline-offset-2">
                  {result.answer.plan.courseTitle} course →
                </Link>
              </div>
            )}
            <button type="button" onClick={onNext} className={cn(buttonVariants({ size: "sm" }), "mt-3")}>{last ? "Finish" : "Next"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The repertoire drill (ADR 0038 §3): each due position, asked once, spaced by result. */
export default function DrillTab() {
  const drill = useDrill();
  const [index, setIndex] = useState(0);
  const [batch, setBatch] = useState<DrillItem[] | null>(null);

  if (drill.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading the drill…</p>;
  if (drill.isError) {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not load the drill: {drill.error.message}</p>
        <button type="button" onClick={() => drill.refetch()} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Try again</button>
      </div>
    );
  }
  // The batch is fixed while drilling, so answering does not reshuffle it.
  const items = batch ?? drill.data.items;
  if (drill.data.positions === 0) {
    return (
      <p className="rounded-lg border p-4 text-sm">
        Your repertoire is empty, so there is nothing to drill yet.{" "}
        <Link to="/repertoire?tab=tree" className="underline underline-offset-2">Add a line from a course or on the board</Link>.
      </p>
    );
  }
  if (items.length === 0 || index >= items.length) {
    return (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">{index > 0 ? `Done: ${index} ${index === 1 ? "position" : "positions"} drilled.` : "Nothing is due right now."}</p>
        <p className="mt-1 text-muted-foreground">Positions come back on their own schedule. Meanwhile, see where your games leave the repertoire.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {index > 0 && (
            <button type="button" className={buttonVariants({ size: "sm", variant: "secondary" })}
              onClick={() => { setBatch(null); setIndex(0); drill.refetch(); }}>
              Check for more
            </button>
          )}
          <Link to="/repertoire?tab=deviations" className={buttonVariants({ size: "sm" })}>Your deviations →</Link>
        </div>
      </div>
    );
  }
  const item = items[index];
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Position {index + 1} of {items.length} · {drill.data.dueCount} due in all</p>
      <Question key={`${item.color}-${item.positionKey}`} item={item} last={index + 1 >= items.length}
        onNext={() => { setBatch(items); setIndex((i) => i + 1); }} />
    </div>
  );
}
