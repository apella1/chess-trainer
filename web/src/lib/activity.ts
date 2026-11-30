import type { JobSummary } from "@/types/jobs";

/** Analysis covers engine analysis and puzzle generation. */
export const ANALYSIS_KINDS = ["analyze_game", "generate_puzzles"];

function count(summary: JobSummary, kinds: string[], statuses: string[]) {
  return kinds.reduce(
    (n, kind) => n + statuses.reduce((m, s) => m + (summary.byKind[kind]?.[s] ?? 0), 0),
    0,
  );
}

export interface Activity {
  syncing: boolean;
  analysisLeft: number;
  reviewsLeft: number;
  failed: number;
}

export function describeActivity(summary: JobSummary | undefined, syncing: boolean): Activity {
  return {
    syncing,
    analysisLeft: summary ? count(summary, ANALYSIS_KINDS, ["pending", "running"]) : 0,
    reviewsLeft: summary ? count(summary, ["review_game"], ["pending", "running"]) : 0,
    failed: summary?.failed ?? 0,
  };
}
