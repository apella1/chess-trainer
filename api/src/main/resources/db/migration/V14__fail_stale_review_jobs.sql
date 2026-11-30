-- V14: mark never-claimable review jobs as failed (ADR 0016). Data only; no schema change.
--
-- Before ADR 0014, analysis queued a review_game job for every game automatically. Since
-- ADR 0014 the worker claims only reviews requested on demand (payload on_demand = true), so
-- those older jobs stay 'pending' forever. They become 'failed' with an explanatory last_error.
-- Nothing is deleted. They appear in the failed-jobs list, and retrying one marks it on_demand
-- so it can run. Scoped to pending review_game jobs without on_demand: no other job, and no
-- user data, is touched.

UPDATE analysis_jobs
SET status      = 'failed',
    last_error  = 'superseded by ADR 0014 (reviews are generated on demand)',
    finished_at = now()
WHERE kind = 'review_game'
  AND status = 'pending'
  AND COALESCE(payload->>'on_demand', '') <> 'true';
