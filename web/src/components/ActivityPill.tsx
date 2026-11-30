import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fetchJobSummary } from "@/api/jobs";
import { fetchSyncProgress } from "@/api/sync";
import { setActiveSyncId, useActiveSyncId } from "@/lib/activeSync";
import { POLLING } from "@/lib/polling";
import { describeActivity } from "@/lib/activity";

/**
 * Header indicator for background work: sync, analysis, and reviews, plus failed jobs. It polls
 * quickly while work is active and slowly when idle, never blocks the page, and links to the
 * Status page, where failed jobs can be retried.
 */
export default function ActivityPill() {
  const queryClient = useQueryClient();
  const syncId = useActiveSyncId();

  const summaryQuery = useQuery({
    queryKey: ["job-summary"],
    queryFn: fetchJobSummary,
    refetchInterval: (q) => {
      const t = q.state.data?.total;
      return t && t.pending + t.running > 0 ? POLLING.JOB_SUMMARY : POLLING.ACTIVITY_IDLE;
    },
  });

  const syncQuery = useQuery({
    queryKey: ["sync-progress", syncId],
    queryFn: () => fetchSyncProgress(syncId!),
    enabled: syncId !== null,
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "running" ? false : POLLING.SYNC_PROGRESS),
  });

  const sync = syncQuery.data;
  const syncFinished = sync !== undefined && sync.status !== "running";
  useEffect(() => {
    if (!syncFinished) return;
    setActiveSyncId(null);
    queryClient.invalidateQueries({ queryKey: ["job-summary"] });
    queryClient.invalidateQueries({ queryKey: ["games"] });
  }, [syncFinished, queryClient]);

  const syncing = syncId !== null && !syncFinished && !syncQuery.isError;
  const a = describeActivity(summaryQuery.data?.total, syncing);
  const busy = a.syncing || a.analysisLeft > 0 || a.reviewsLeft > 0;

  const parts: string[] = [];
  if (a.syncing) {
    parts.push(sync && sync.archivesTotal > 0
      ? `Syncing ${sync.archivesProcessed}/${sync.archivesTotal}`
      : "Syncing");
  }
  if (a.analysisLeft > 0) parts.push(`Analyzing ${a.analysisLeft}`);
  if (a.reviewsLeft > 0) parts.push(a.reviewsLeft === 1 ? "Writing review" : `Writing ${a.reviewsLeft} reviews`);
  if (parts.length === 0) parts.push(summaryQuery.isError ? "Status unknown" : "Idle");

  return (
    <Link
      to={a.failed > 0 ? "/status#failed-jobs" : "/status"}
      className="flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition hover:bg-muted"
      aria-label={`Background activity: ${parts.join(", ")}${a.failed > 0 ? `, ${a.failed} failed` : ""}`}
    >
      <span
        aria-hidden
        className={`h-2 w-2 rounded-full ${
          busy ? "animate-pulse bg-blue-500" : summaryQuery.isError ? "bg-muted-foreground" : "bg-green-500"
        }`}
      />
      <span role="status" aria-live="polite" className="whitespace-nowrap">{parts.join(" · ")}</span>
      {a.failed > 0 && (
        <span className="whitespace-nowrap rounded-full bg-red-100 px-1.5 text-red-700 dark:bg-red-950 dark:text-red-300">
          {a.failed} failed
        </span>
      )}
    </Link>
  );
}
