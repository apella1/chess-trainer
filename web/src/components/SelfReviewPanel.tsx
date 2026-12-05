import { Button } from "@/components/ui/Button";
import { moveLabel } from "@/lib/moves";
import type { MoveWithEval } from "@/types/games";
import type { SelfReviewMark } from "@/types/selfReview";

interface Props {
  moves: MoveWithEval[];
  currentMove: number;
  userColor: string | null;
  marks: SelfReviewMark[];
  /** The ply whose better move is being entered on the board, if any. */
  proposingFor: number | null;
  onToggleMark: (ply: number) => void;
  onPropose: (ply: number | null) => void;
  onShow: (ply: number) => void;
  onSubmit: () => void;
  onCancel: () => void;
  submitting: boolean;
  error: string | null;
}

/**
 * Review it yourself (ADR 0036 §2): step through the game with the engine hidden, mark the
 * moments that mattered, and propose better moves for your own. Nothing is revealed until submit.
 */
export default function SelfReviewPanel({
  moves, currentMove, userColor, marks, proposingFor, onToggleMark, onPropose, onShow, onSubmit, onCancel, submitting, error,
}: Props) {
  const move = currentMove > 0 ? moves[currentMove - 1] : undefined;
  const marked = marks.find((m) => m.ply === currentMove);
  const own = move?.color === userColor;
  return (
    <section aria-labelledby="self-review-title" className="mt-4 rounded-lg border border-primary/30 p-3 text-sm">
      <h3 id="self-review-title" className="font-semibold">Review it yourself</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        The engine, the coach and the review are hidden. Step through the game and mark the moves where you think the game
        turned. For your own moves, you can propose a better one.
      </p>

      {move ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-medium">{moveLabel(move.ply, move.san)}</span>
          <Button variant={marked ? "primary" : "secondary"} size="sm" aria-pressed={!!marked} onClick={() => onToggleMark(move.ply)}>
            {marked ? "★ Marked" : "Mark this moment"}
          </Button>
          {own && (
            <Button variant="ghost" size="sm" aria-pressed={proposingFor === move.ply}
              onClick={() => onPropose(proposingFor === move.ply ? null : move.ply)}>
              {proposingFor === move.ply ? "Cancel" : marked?.proposedUci ? "Change your better move" : "Propose a better move"}
            </Button>
          )}
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Step to the first move with → to begin.</p>
      )}
      {proposingFor != null && proposingFor === currentMove && (
        <p role="status" className="mt-2 text-xs">The board shows the position before this move: drag the move you would play instead.</p>
      )}

      <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your marks ({marks.length})</h4>
      {marks.length === 0 ? (
        <p className="text-xs text-muted-foreground">None yet. If nothing stood out, you can still submit.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {marks.map((m) => {
            const mv = moves[m.ply - 1];
            return (
              <li key={m.ply} className="flex items-center gap-2">
                <button type="button" onClick={() => onShow(m.ply)} className="underline-offset-2 hover:underline">
                  {mv ? moveLabel(mv.ply, mv.san) : `Ply ${m.ply}`}
                </button>
                {m.proposedUci && <span className="font-mono text-xs text-muted-foreground">you propose {m.proposedUci}</span>}
                <button type="button" aria-label={`Remove the mark on ply ${m.ply}`} onClick={() => onToggleMark(m.ply)}
                  className="ml-auto text-xs text-muted-foreground hover:text-foreground">✕</button>
              </li>
            );
          })}
        </ul>
      )}

      {error && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-400">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={onSubmit} disabled={submitting}>{submitting ? "Checking…" : "Submit and reveal"}</Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>Leave without saving</Button>
      </div>
    </section>
  );
}
