import type { PagedResponse } from "@/types/common";
import type { FailedJob, JobSummaryResponse, RetryJobResponse } from "@/types/jobs";

export async function fetchJobSummary(): Promise<JobSummaryResponse> {
  const res = await fetch("/api/jobs/summary");
  if (!res.ok) throw new Error(`Failed to fetch job summary: ${res.status}`);
  return res.json() as Promise<JobSummaryResponse>;
}

export async function fetchFailedJobs(page = 0, size = 20, kind?: string): Promise<PagedResponse<FailedJob>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (kind) params.set("kind", kind);
  const res = await fetch(`/api/jobs/failed?${params}`);
  if (!res.ok) throw new Error(`Failed to fetch failed jobs: ${res.status}`);
  return res.json() as Promise<PagedResponse<FailedJob>>;
}

export async function retryJob(id: string): Promise<RetryJobResponse> {
  const res = await fetch(`/api/jobs/${id}/retry`, { method: "POST" });
  if (!res.ok) throw new Error(`Failed to retry job: ${res.status}`);
  return res.json() as Promise<RetryJobResponse>;
}
