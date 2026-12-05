import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { fetchFailedJobs, retryJob } from "@/api/jobs";
import Pagination from "@/components/Pagination";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;

const KIND_LABELS: Record<string, string> = {
  analyze_game: "Analysis",
  generate_puzzles: "Puzzles",
  review_game: "Review",
};

const KINDS = ["", ...Object.keys(KIND_LABELS)];

function kindLabel(kind: string) {
  return KIND_LABELS[kind] ?? kind.replace(/_/g, " ");
}

/**
 * Failed jobs with their last error, and a retry per job (ADR 0016). Retrying puts the job back
 * in the queue; the activity pill then shows it running.
 */
export default function FailedJobs() {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(0);
  const sectionRef = useRef<HTMLElement>(null);
  const { hash } = useLocation();

  // The activity pill links to /status#failed-jobs.
  useEffect(() => {
    if (hash === "#failed-jobs") sectionRef.current?.scrollIntoView({ block: "start" });
  }, [hash]);

  const failedQuery = useQuery({
    queryKey: ["failed-jobs", kind, page],
    queryFn: () => fetchFailedJobs(page, PAGE_SIZE, kind || undefined),
  });

  const retry = useMutation({
    mutationFn: retryJob,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["failed-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["job-summary"] });
    },
  });

  const data = failedQuery.data;

  return (
    <section ref={sectionRef} id="failed-jobs" aria-labelledby="failed-jobs-title" className="mt-10 scroll-mt-16">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 id="failed-jobs-title" className="text-lg font-semibold">Failed jobs</h2>
        {data && <span className="text-sm text-muted-foreground">{data.totalElements}</span>}
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          Kind
          <select
            value={kind}
            onChange={(e) => { setKind(e.target.value); setPage(0); }}
            className="rounded border bg-background px-2 py-1 text-foreground"
          >
            {KINDS.map((k) => <option key={k} value={k}>{k ? kindLabel(k) : "All"}</option>)}
          </select>
        </label>
      </div>

      {failedQuery.isPending && <p className="animate-pulse text-sm text-muted-foreground">Loading failed jobs…</p>}
      {failedQuery.isError && <p className="text-sm text-red-700 dark:text-red-400">Could not load failed jobs.</p>}
      {data && data.content.length === 0 && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          No failed jobs. Background work is going through.{" "}
          <Link to="/games" className="text-primary underline-offset-2 hover:underline">Back to your games →</Link>
        </p>
      )}
      {retry.isError && <p className="mb-2 text-sm text-red-700 dark:text-red-400" role="alert">Could not retry that job. It may have been retried already.</p>}

      {data && data.content.length > 0 && (
        <>
          <ul className="divide-y rounded-lg border">
            {data.content.map((job) => (
              <li key={job.id} className="flex flex-col gap-2 p-3 text-sm sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{kindLabel(job.kind)}</span>
                    <span className="text-xs text-muted-foreground">
                      {job.attempts}/{job.maxAttempts} attempts
                      {job.finishedAt && ` · ${new Date(job.finishedAt).toLocaleString()}`}
                    </span>
                    {job.gameId && (
                      <Link to={`/games/${job.gameId}`} className="text-xs text-primary underline-offset-2 hover:underline">
                        Open game
                      </Link>
                    )}
                  </div>
                  <p className="mt-1 break-words font-mono text-xs text-red-700 dark:text-red-400">
                    {job.lastError ?? "No error recorded"}
                  </p>
                </div>
                <button
                  onClick={() => retry.mutate(job.id)}
                  disabled={retry.isPending && retry.variables === job.id}
                  className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "shrink-0 text-xs")}
                  aria-label={`Retry ${kindLabel(job.kind).toLowerCase()} job`}
                >
                  {retry.isPending && retry.variables === job.id ? "Retrying…" : "Retry"}
                </button>
              </li>
            ))}
          </ul>
          {data.totalPages > 1 && (
            <div className="mt-3">
              <Pagination page={page} totalPages={data.totalPages} onPage={setPage} totalElements={data.totalElements} pageSize={PAGE_SIZE} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
