import { getJson, sendJson } from "@/api/http";
import type { PagedResponse } from "@/types/common";
import type { FailedJob, JobSummaryResponse, RetryJobResponse } from "@/types/jobs";

/** Jobs for the players you link (ADR 0017). */
export const fetchJobSummary = () => getJson<JobSummaryResponse>("/api/jobs/summary", "Failed to fetch job summary");

export function fetchFailedJobs(page = 0, size = 20, kind?: string): Promise<PagedResponse<FailedJob>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (kind) params.set("kind", kind);
  return getJson<PagedResponse<FailedJob>>(`/api/jobs/failed?${params}`, "Failed to fetch failed jobs");
}

export const retryJob = (id: string) =>
  sendJson<RetryJobResponse>(`/api/jobs/${id}/retry`, "POST", undefined, "Failed to retry job");
