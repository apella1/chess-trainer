/**
 * Polling intervals in milliseconds.
 * All polling intervals are defined here so they can be changed in one place.
 */
export const POLLING = {
  /** Worker status and service health on the Status page */
  STATUS_PAGE: 10_000,
  /** Job progress summary while jobs are pending or running */
  JOB_SUMMARY: 3_000,
  /** Sync progress while a sync is running */
  SYNC_PROGRESS: 2_000,
  /** Due-review badge in the sidebar (reviews become due as time passes) */
  DUE_REVIEWS: 60_000,
  /** Review requests while one is queued or being written, tab visible (ADR 0020) */
  REVIEW_REQUESTS: 4_000,
  /** The same while the tab is hidden: slower, but the notification still arrives */
  REVIEW_REQUESTS_HIDDEN: 30_000,
  /** Onboarding wizard while games are fetched and the first pass runs (ADR 0021) */
  ONBOARDING: 2_000,
  /** A coach conversation while a question waits for its answer (ADR 0022) */
  COACH: 2_000,
  /** The same while the tab is hidden */
  COACH_HIDDEN: 15_000,
  /** Weekly reports in the bell; listing them creates last week's report when due (ADR 0033) */
  WEEKLY_REPORTS: 300_000,
  /** A finished practice game until its analysis is done (ADR 0039) */
  PRACTICE_ANALYSIS: 5_000,
} as const;
