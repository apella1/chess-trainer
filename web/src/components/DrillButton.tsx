import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useCreateDrill } from "@/hooks/useSelfReview";
import { cn } from "@/lib/utils";

interface Props {
  gameId: string;
  ply: number;
  className?: string;
}

/**
 * Drill this (ADR 0036 §3): the position before your move becomes your own puzzle, due now in
 * your sessions. Making it twice reuses the same puzzle.
 */
export default function DrillButton({ gameId, ply, className }: Props) {
  const drill = useCreateDrill(gameId);
  const result = drill.data;
  return (
    <div className={className}>
      {!result && (
        <Button variant="secondary" size="sm" onClick={() => drill.mutate(ply)} disabled={drill.isPending}>
          {drill.isPending ? "Making the drill…" : "🎯 Drill this"}
        </Button>
      )}
      {drill.isError && (
        <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{drill.error.message}</p>
      )}
      {result && (
        <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-2 text-xs dark:border-green-900 dark:bg-green-950/40">
          <p className="font-medium">
            {result.created ? "Added to your puzzles, due now." : "This position is already one of your puzzles. It is due now."}
          </p>
          <p className="mt-0.5 text-muted-foreground">
            {result.clearBest
              ? "The engine sees one clearly best move here."
              : `Other moves are close to the best (${result.gapToSecond?.toFixed(1)} points apart): the drill asks for the engine's first choice.`}
          </p>
          <Link to="/sessions" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            Practise it now →
          </Link>
        </div>
      )}
    </div>
  );
}
