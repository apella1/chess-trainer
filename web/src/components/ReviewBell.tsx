import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, X } from "lucide-react";
import { useMarkRequestSeen, useReviewRequests } from "@/hooks/useReviewRequests";
import { describeRequest, isFinished, isOpen } from "@/lib/reviewRequests";
import type { ReviewRequest } from "@/types/reviews";

function gameLabel(r: ReviewRequest) {
  const when = r.playedAt ? new Date(r.playedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : null;
  return `vs ${r.opponent ?? "opponent"}${when ? `, ${when}` : ""}`;
}

/**
 * In-app notifications for requested reviews (ADR 0020): the badge counts finished, unseen
 * requests; the menu lists them (and the ones still running) with a link to each game. Opening a
 * finished one, or dismissing it, marks it seen. A disclosure menu: Esc and outside clicks close it.
 */
export default function ReviewBell() {
  const requests = useReviewRequests().data ?? [];
  const markSeen = useMarkRequestSeen();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const finished = requests.filter(isFinished);
  const running = requests.filter(isOpen);
  const label = finished.length === 0 ? "Review notifications" : `Review notifications: ${finished.length} new`;

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className="relative rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <Bell size={18} aria-hidden />
        {finished.length > 0 && (
          <span
            aria-hidden
            className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground"
          >
            {finished.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-lg border bg-background p-2 shadow-lg">
          <p className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reviews</p>
          {requests.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              Nothing new. Ask for a review from any analyzed game; it appears here when it is ready.
            </p>
          ) : (
            <ul className="space-y-1">
              {[...finished, ...running].map((r) => (
                <li key={r.id} className="flex items-start gap-1 rounded-md hover:bg-muted">
                  <Link
                    to={`/games/${r.gameId}`}
                    onClick={() => {
                      if (isFinished(r)) markSeen.mutate(r.id);
                      setOpen(false);
                    }}
                    className="min-w-0 flex-1 px-2 py-1.5 text-sm"
                  >
                    <span className={`block font-medium ${r.status === "FAILED" ? "text-red-700 dark:text-red-400" : ""}`}>
                      {describeRequest(r)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{gameLabel(r)}</span>
                  </Link>
                  {isFinished(r) && (
                    <button
                      onClick={() => markSeen.mutate(r.id)}
                      aria-label={`Dismiss: ${describeRequest(r)}, ${gameLabel(r)}`}
                      className="m-1 rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <X size={14} aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
