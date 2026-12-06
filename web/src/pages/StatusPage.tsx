import { useQuery } from "@tanstack/react-query";
import { fetchStatus } from "@/api/status";
import FailedJobs from "@/components/FailedJobs";
import { POLLING } from "@/lib/polling";
import type { AiStatus, StatusResponse } from "@/types/status";
import { APP, PAGES } from "@/lib/brand";

type ServiceLevel = "ok" | "stale" | "down" | "model_not_ready" | "blocked" | "unknown";

interface BadgeProps {
  status: ServiceLevel;
}

function StatusBadge({ status }: BadgeProps) {
  const styles: Record<ServiceLevel, string> = {
    ok: "bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-400 border-green-300 dark:border-green-900",
    stale: "bg-yellow-100 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-400 border-yellow-300 dark:border-yellow-900",
    down: "bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-400 border-red-300 dark:border-red-900",
    model_not_ready: "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-300 dark:border-amber-900",
    blocked: "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-400 border-amber-300 dark:border-amber-900",
    unknown: "bg-gray-100 dark:bg-gray-950/40 text-gray-600 dark:text-gray-400 border-gray-300 dark:border-gray-900",
  };
  const labels: Record<ServiceLevel, string> = {
    ok: "ok",
    stale: "stale",
    down: "down",
    model_not_ready: "downloading",
    blocked: "blocked",
    unknown: "unknown",
  };
  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

interface ServiceRowProps {
  name: string;
  status: ServiceLevel;
  detail?: string;
}

function ServiceRow({ name, status, detail }: ServiceRowProps) {
  return (
    <div className="flex items-center justify-between rounded-lg border px-4 py-3">
      <div>
        <p className="font-medium">{name}</p>
        {detail && <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>}
      </div>
      <StatusBadge status={status} />
    </div>
  );
}

function buildWorkerDetail(data: StatusResponse): string | undefined {
  const { worker } = data;
  if (worker.status === "down") return "No heartbeat received";
  if (worker.lastSeenSeconds != null) {
    const base = `Last heartbeat ${worker.lastSeenSeconds}s ago`;
    const job = worker.details.currentJobKind;
    return job ? `${base} · Running: ${job}` : base;
  }
  return undefined;
}

/** "AI model (ollama · qwen3:8b)"; the coach model too when it differs. */
function aiName(ai: AiStatus): string {
  if (!ai.provider) return "AI model";
  const models = ai.coachModel && ai.coachModel !== ai.model ? `${ai.model}, coach ${ai.coachModel}` : ai.model;
  return `AI model (${ai.provider} · ${models})`;
}

function buildAiDetail(ai: AiStatus): string | undefined {
  const where = ai.provider ? (ai.remote ? `Hosted at ${ai.host}` : "On this computer") : null;
  const parts = [ai.detail, ai.status === "blocked" ? null : where].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export default function StatusPage() {
  const { data, isLoading, isError, dataUpdatedAt } = useQuery({
    queryKey: ["status"],
    queryFn: fetchStatus,
    refetchInterval: POLLING.STATUS_PAGE,
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">{APP.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{PAGES.status.subtitle}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">Real-time service connectivity</p>
      </div>

      {isLoading && (
        <p className="text-sm text-muted-foreground">Checking services…</p>
      )}

      {isError && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-400">
          Could not reach the API. Is the server running?
        </div>
      )}

      {data && (
        <div className="space-y-3">
          <ServiceRow name="API" status={data.api} />
          <ServiceRow name="Database" status={data.database} />
          <ServiceRow
            name="Worker"
            status={data.worker.status}
            detail={buildWorkerDetail(data)}
          />
          <ServiceRow name={aiName(data.ai)} status={data.ai.status} detail={buildAiDetail(data.ai)} />
        </div>
      )}

      {dataUpdatedAt > 0 && (
        <p className="mt-4 text-xs text-muted-foreground">
          Updated {new Date(dataUpdatedAt).toLocaleTimeString()} · refreshes every{" "}
          {POLLING.STATUS_PAGE / 1000}s
        </p>
      )}

      <FailedJobs />
    </div>
  );
}
