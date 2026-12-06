export interface WorkerStatus {
  status: "ok" | "stale" | "down";
  lastSeenSeconds: number | null;
  details: {
    llmProvider?: string;
    llmModel?: string;
    llmReachable?: boolean;
    llmModelReady?: boolean;
    currentJobId?: string;
    currentJobKind?: string;
  };
}

/** The AI model for reviews and the coach (ADR 0043), as Spring's AiStatus. */
export interface AiStatus {
  status: "ok" | "down" | "model_not_ready" | "blocked" | "unknown";
  provider: string | null;
  model: string | null;
  coachModel: string | null;
  host: string | null;
  /** True when the server is not on this computer: facts are sent there (only if allowed). */
  remote: boolean;
  detail: string | null;
}

export interface StatusResponse {
  api: "ok" | "down";
  database: "ok" | "down";
  worker: WorkerStatus;
  ai: AiStatus;
}
