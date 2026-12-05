import { Link } from "react-router-dom";
import DrillButton from "@/components/DrillButton";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { moveLabel } from "@/lib/moves";
import { turningPointLabel, VERDICT_TEXT } from "@/lib/selfReview";
import type { SelfReview } from "@/types/selfReview";
import { cn } from "@/lib/utils";

interface Props {
  gameId: string;
  review: SelfReview;
  onShow: (ply: number) => void;
}

/** What the engine found next to what you found (ADR 0036 §2), with Drill this on your missed moves. */
export default function SelfReviewReveal({ gameId, review, onShow }: Props) {
  const missedOwn = review.turningPoints.filter((t) => !t.found && t.point.ownMove);
  return (
    <section aria-labelledby="reveal-title" className="mt-4 rounded-lg border p-3 text-sm">
      <h3 id="reveal-title" className="font-semibold">
        Your review: {review.total === 0 ? "the engine saw no turning points" : `you found ${review.found} of ${review.total} turning points`}
      </h3>
      {review.stale && (
        <p className="mt-1 text-xs text-muted-foreground">The game was re-analyzed since this review; you can review it again.</p>
      )}

      {review.turningPoints.length > 0 && (
        <ul className="mt-2 space-y-1">
          {review.turningPoints.map(({ point, found }) => (
            <li key={point.ply} className="flex items-start gap-2">
              <span aria-hidden className={found ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}>{found ? "✓" : "✗"}</span>
              <span className="sr-only">{found ? "Found:" : "Missed:"}</span>
              <button type="button" onClick={() => onShow(point.ply)} className="text-left underline-offset-2 hover:underline">
                {moveLabel(point.ply, point.san)} {point.ownMove ? "(you)" : "(opponent)"}
                <span className="block text-xs text-muted-foreground">
                  {turningPointLabel(point.kinds)}: your chances {Math.round(point.playerWinPctBefore)}% → {Math.round(point.playerWinPctAfter)}%
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {review.marks.some((m) => m.proposal) && (
        <>
          <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your better moves</h4>
          <ul className="mt-1 space-y-1">
            {review.marks.filter((m) => m.proposal).map((m) => {
              const p = m.proposal!;
              const v = VERDICT_TEXT[p.verdict];
              return (
                <li key={m.ply}>
                  <button type="button" onClick={() => onShow(m.ply)} className="underline-offset-2 hover:underline">
                    Instead of {moveLabel(m.ply, m.san)}: <span className="font-mono">{p.uci}</span>
                  </button>{" "}
                  <span className={cn("text-xs", v.className)}>
                    {v.label}
                    {p.loss != null && p.loss > 0 && ` (−${p.loss.toFixed(1)} points)`}
                    {p.verdict === "unchecked" && p.atLeastLoss != null && `: it loses at least ${p.atLeastLoss.toFixed(1)} points`}
                  </span>
                  {p.verdict !== "best" && p.bestUci && (
                    <span className="block text-xs text-muted-foreground">Engine&apos;s best: <span className="font-mono">{p.bestUci}</span></span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {missedOwn.length > 0 && (
        <>
          <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Train what you missed</h4>
          <ul className="mt-1 space-y-2">
            {missedOwn.map(({ point }) => (
              <li key={point.ply}>
                <span className="text-xs">{moveLabel(point.ply, point.san)}</span>
                <DrillButton gameId={gameId} ply={point.ply} className="mt-1" />
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-3 border-t pt-3">
        <Link to="/games?tab=review" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          Next game to review →
        </Link>
      </div>
    </section>
  );
}
