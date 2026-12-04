import { moveLabel } from "@/lib/moves";
import { turningPointLabel } from "@/lib/selfReview";
import type { TurningPoint } from "@/types/selfReview";
import { cn } from "@/lib/utils";

interface Props {
  points: TurningPoint[];
  currentPly: number;
  onShow: (ply: number) => void;
}

/** The engine's turning points of a game (ADR 0036 §1), each a jump to that move. */
export default function TurningPointsList({ points, currentPly, onShow }: Props) {
  return (
    <section aria-labelledby="turning-points-title" className="mt-4 rounded-lg border p-3">
      <h3 id="turning-points-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Turning points
      </h3>
      {points.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No big swings: neither side lost 10 or more points of winning chances in one move.
        </p>
      ) : (
        <ul className="space-y-1">
          {points.map((p) => (
            <li key={p.ply}>
              <button
                type="button"
                onClick={() => onShow(p.ply)}
                aria-current={currentPly === p.ply ? "step" : undefined}
                className={cn(
                  "w-full rounded px-2 py-1 text-left text-sm hover:bg-muted",
                  currentPly === p.ply && "bg-primary/10",
                )}
              >
                <span className="font-medium">{moveLabel(p.ply, p.san)}</span>
                <span className="text-muted-foreground"> {p.ownMove ? "(you)" : "(opponent)"}</span>
                <span className="block text-xs text-muted-foreground">
                  {turningPointLabel(p.kinds)}: your chances {Math.round(p.playerWinPctBefore)}% → {Math.round(p.playerWinPctAfter)}%
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
