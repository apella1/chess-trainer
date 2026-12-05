import { useState } from "react";
import { Link } from "react-router-dom";
import Pagination from "@/components/Pagination";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useReviewQueue } from "@/hooks/useSelfReview";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

/**
 * Serious games (rapid and daily) from the last 30 days that you have not reviewed yourself,
 * newest first (ADR 0036 §4). Bullet and blitz are never queued.
 */
export default function ReviewQueue() {
  const [page, setPage] = useState(0);
  const queue = useReviewQueue(page, PAGE_SIZE);

  if (queue.isLoading) return <div className="py-12 text-center text-sm text-muted-foreground">Loading games to review…</div>;
  if (queue.isError) return <div role="alert" className="py-12 text-center text-sm text-red-700 dark:text-red-400">Error loading games to review.</div>;
  const data = queue.data!;

  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">
        Your rapid and daily games from the last 30 days that you have not reviewed yourself. Reviewing a serious game first on
        your own, then with the engine, is how it turns into training. Bullet and blitz games stay in All games.
      </p>
      {data.content.length === 0 ? (
        <div className="rounded-lg border py-10 text-center text-sm text-muted-foreground">
          <p>Nothing to review: every recent rapid and daily game is reviewed.</p>
          <p className="mt-2">Play a rapid game, sync it, and it will wait here once it is analyzed.</p>
          <Link to="/plan" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3")}>
            Back to today&apos;s plan →
          </Link>
        </div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.content.map(({ game, turningPoints }) => (
            <li key={game.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="flex-1">
                <p className="font-medium">
                  vs {game.oppUsername ?? "Unknown"}{" "}
                  <span className="font-normal capitalize text-muted-foreground">
                    · {game.result ?? "—"} as {game.userColor ?? "?"} · {game.timeClass}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {game.playedAt ? new Date(game.playedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"}
                  {game.openingName && ` · ${game.openingName}`}
                  {` · ${turningPoints} turning point${turningPoints === 1 ? "" : "s"} to find`}
                </p>
              </div>
              <Link to={`/games/${game.id}?self=1`} className={buttonVariants({ size: "sm" })}>Review it yourself</Link>
            </li>
          ))}
        </ul>
      )}
      {data.totalPages > 1 && (
        <Pagination page={data.page} totalPages={data.totalPages} totalElements={data.totalElements} pageSize={PAGE_SIZE} onPage={setPage} />
      )}
    </div>
  );
}
