import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fetchSyncProgress } from "@/api/sync";
import { useReviewRequests } from "@/hooks/useReviewRequests";
import { setActiveSyncId, useActiveSyncId } from "@/lib/activeSync";
import { POLLING } from "@/lib/polling";
import { isOpen } from "@/lib/reviewRequests";

/**
 * Header indicator for the work the player started: a sync, and the reviews they asked for
 * (ADR 0020). Engine analysis counts and failed jobs live on the Status page, not here. It links
 * to the Status page.
 */
export default function ActivityPill() {
  const queryClient = useQueryClient();
  const syncId = useActiveSyncId();
  const requests = useReviewRequests();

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
  const open = (requests.data ?? []).filter(isOpen);
  const writing = open.some((r) => r.status === "WRITING");
  const busy = syncing || open.length > 0;

  const parts: string[] = [];
  if (syncing) {
    parts.push(sync && sync.archivesTotal > 0 ? `Syncing ${sync.archivesProcessed}/${sync.archivesTotal}` : "Syncing");
  }
  if (open.length === 1) parts.push(writing ? "Writing review" : "Review queued");
  else if (open.length > 1) parts.push(writing ? `Writing 1 of ${open.length} reviews` : `${open.length} reviews queued`);
  if (parts.length === 0) parts.push("Idle");

  return (
    <Link
      to="/status"
      className="flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition hover:bg-muted"
      aria-label={`Background activity: ${parts.join(", ")}`}
    >
      <span aria-hidden className={`h-2 w-2 rounded-full ${busy ? "animate-pulse bg-blue-500" : "bg-green-500"}`} />
      <span role="status" aria-live="polite" className="whitespace-nowrap">{parts.join(" · ")}</span>
    </Link>
  );
}
