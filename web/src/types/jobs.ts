export interface JobSummary {
  pending: number;
  running: number;
  done: number;
  failed: number;
  byKind: Record<string, Record<string, number>>;
}

export interface JobSummaryResponse {
  total: JobSummary;
}

/** Mirrors FailedJobDto (GET /api/jobs/failed). */
export interface FailedJob {
  id: string;
  kind: string;
  gameId: string | null;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface RetryJobResponse {
  id: string;
  status: string;
}
