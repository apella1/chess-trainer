import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fetchReview } from "@/api/reviews";
import type { KeyMoment, ReviewRequest } from "@/types/reviews";
import { useGameReviewRequest, useMarkRequestSeen, useRequestReview } from "@/hooks/useReviewRequests";
import { describeRequest, isOpen } from "@/lib/reviewRequests";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

interface Props {
  gameId: string;
  analysisStatus: string;
  /** Shows the given ply on the game's board; key moments offer it when set. */
  onShowMove?: (ply: number) => void;
}

function KeyMomentCard({ moment, onShowMove }: { moment: KeyMoment; onShowMove?: (ply: number) => void }) {
  return (
    <div className="h-full rounded-lg border border-amber-200 border-l-4 border-l-amber-400 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:border-l-amber-500 dark:bg-amber-950/30">
      <p className="font-medium">
        Move {Math.ceil(moment.ply / 2)}. <span className="font-mono">{moment.san}</span>
      </p>
      <p className="mt-1 text-muted-foreground">{moment.what_happened}</p>
      <p className="mt-1">
        <span className="font-medium">Better: </span>
        <span className="font-mono">{moment.better_move}</span>
      </p>
      <p className="mt-1 italic text-muted-foreground">{moment.lesson}</p>
      {onShowMove && (
        <button
          type="button"
          onClick={() => onShowMove(moment.ply)}
          className="mt-2 text-primary underline-offset-2 hover:underline"
        >
          Show on board ↑
        </button>
      )}
    </div>
  );
}

/** Progress of a queued or running request: estimate, and that leaving the page is fine. */
function RequestProgress({ request }: { request: ReviewRequest }) {
  return (
    <div role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/40">
      <p className="flex items-center gap-2 font-medium">
        <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-blue-500" />
        {describeRequest(request)}
      </p>
      <p className="mt-1 text-muted-foreground">
        You can keep using the app. The bell at the top tells you when it is ready.
      </p>
    </div>
  );
}

/**
 * The game's AI review (ADR 0014, ADR 0020). Nothing is requested on page load: the player asks
 * with **Get an AI review** (or from "Train this game's mistakes"), sees the estimate, and can
 * leave; the request list in the header announces the result.
 */
export default function ReviewPanel({ gameId, analysisStatus, onShowMove }: Props) {
  const reviewQuery = useQuery({
    queryKey: ["review", gameId],
    queryFn: () => fetchReview(gameId),
    enabled: analysisStatus === "done",
  });
  const request = useGameReviewRequest(gameId);
  const ask = useRequestReview(gameId);
  const regenerate = useRequestReview(gameId, true);
  const markSeen = useMarkRequestSeen();
  const [confirmRegen, setConfirmRegen] = useState(false);

  // Reading the finished review here is reading the notification: mark it seen, once.
  const marked = useRef(new Set<string>());
  const { mutate: seen } = markSeen;
  const shownReview = reviewQuery.data;
  useEffect(() => {
    if (!request || isOpen(request) || request.status === "FAILED" || !shownReview) return;
    if (marked.current.has(request.id)) return;
    marked.current.add(request.id);
    seen(request.id);
  }, [request, shownReview, seen]);

  if (analysisStatus !== "done") {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        A review can be written once the engine has analyzed this game.
      </div>
    );
  }

  if (reviewQuery.isLoading) {
    return <div className="text-sm text-muted-foreground">Loading review…</div>;
  }

  if (reviewQuery.isError) {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        <p>Could not load the review.</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => reviewQuery.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!reviewQuery.data) {
    if (request && isOpen(request)) return <RequestProgress request={request} />;
    const failed = request?.status === "FAILED" || ask.isError;
    return (
      <div className="rounded-lg border p-4 text-sm">
        {failed ? (
          <p className="font-medium text-red-700 dark:text-red-400" role="alert">
            {ask.isError ? "Could not request a review." : "The review could not be written. The local AI may be offline."}
          </p>
        ) : (
          <p className="text-muted-foreground">
            The local AI reads the engine&apos;s findings and explains this game in plain English: the key moments, what
            you did well, and one habit to work on. It takes a minute or two.
          </p>
        )}
        <Button className="mt-3" onClick={() => ask.mutate()} disabled={ask.isPending}>
          {ask.isPending ? "Requesting…" : failed ? "Try again" : "Get an AI review"}
        </Button>
      </div>
    );
  }

  const review = reviewQuery.data;
  const rj = review.reviewJson;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {review.model} · {review.promptVersion}
          </span>
          {review.validationStatus === "flagged" && (
            <span className="rounded bg-amber-100 dark:bg-amber-950/40 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-400">
              ⚠ flagged
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setConfirmRegen(true)}
          disabled={regenerate.isPending || (request != null && isOpen(request))}
          className="text-xs"
        >
          {regenerate.isPending ? "Requesting…" : "Regenerate"}
        </Button>
        <ConfirmDialog
          open={confirmRegen}
          title="Write a new review?"
          confirmLabel="Write a new review"
          onCancel={() => setConfirmRegen(false)}
          onConfirm={() => {
            setConfirmRegen(false);
            regenerate.mutate();
          }}
        >
          The local AI writes a fresh review of this game, which takes a minute or two. The new review is shown here
          when it is ready; this one is kept in the history.
        </ConfirmDialog>
      </div>

      {request && isOpen(request) && <RequestProgress request={request} />}
      {request?.status === "FAILED" && request.regenerate && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          The new review could not be written; this one is unchanged.
        </p>
      )}

      {rj ? (
        <>
          {/* Summary: one wide card */}
          <div className="rounded-lg border border-l-4 border-l-primary p-4">
            <p className="leading-relaxed">{rj.summary}</p>
            <p className="mt-2 text-sm text-muted-foreground">{rj.result_explanation}</p>
          </div>

          {/* Key moments: a grid of cards, not a column */}
          {rj.key_moments?.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Key Moments
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {rj.key_moments.map((km, i) => (
                  <KeyMomentCard key={i} moment={km} onShowMove={onShowMove} />
                ))}
              </div>
            </div>
          )}

          {/* Strengths and the habit to fix, side by side */}
          {(rj.strengths?.length > 0 || rj.habit_to_fix) && (
            <div className="grid gap-3 md:grid-cols-2">
              {rj.strengths?.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
                  <h3 className="mb-2 font-medium text-emerald-800 dark:text-emerald-300">What You Did Well</h3>
                  <ul className="space-y-1.5">
                    {rj.strengths.map((s, i) => (
                      <li key={i} className="flex gap-2">
                        <span aria-hidden className="text-emerald-700 dark:text-emerald-400">✓</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Habit to fix + practice suggestion */}
              {rj.habit_to_fix && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm dark:border-blue-900 dark:bg-blue-950/30">
                  <h3 className="font-medium text-blue-800 dark:text-blue-300">Habit to fix</h3>
                  <p className="mt-1 text-blue-700 dark:text-blue-200">{rj.habit_to_fix}</p>
                  {rj.practice_suggestion && (
                    <p className="mt-2 italic text-blue-600 dark:text-blue-300">{rj.practice_suggestion}</p>
                  )}
                  {/* Bridge: Review → practise the habit, on this game's own mistakes */}
                  <Link
                    to={`/sessions?game=${gameId}`}
                    className={cn(buttonVariants({ variant: "primary", size: "sm" }), "mt-3")}
                  >
                    Practise it on this game&apos;s mistakes →
                  </Link>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{review.reviewText}</p>
      )}
    </div>
  );
}
