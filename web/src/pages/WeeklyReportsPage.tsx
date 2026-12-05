import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useCreateWeeklyReport, useMarkWeeklyReportSeen, useWeeklyReport, useWeeklyReports } from "@/hooks/useDiagnosis";
import { costInWords, movementText, periodLabel, priorityLink, signed } from "@/lib/diagnosis";
import { typeLabel } from "@/lib/mistakeTypes";
import { cn } from "@/lib/utils";
import type { WeeklyReport } from "@/types/diagnosis";

const MOVEMENT_CLASS: Record<string, string> = {
  worse: "text-red-700 dark:text-red-400",
  better: "text-green-700 dark:text-green-400",
  same: "text-muted-foreground",
  new: "text-muted-foreground",
};

function ReportView({ report }: { report: WeeklyReport }) {
  const r = report.report;
  const games = Object.values(r.gamesByTimeClass).reduce((a, b) => a + b, 0);
  return (
    <article aria-labelledby="report-title" className="space-y-6">
      <header>
        <h2 id="report-title" className="text-xl font-semibold">
          {report.kind === "weekly" ? "Week of " : "Last 7 days: "}
          {periodLabel(report.periodStart, report.periodEnd)}
        </h2>
        <p className="text-xs text-muted-foreground">
          Saved {new Date(report.createdAt).toLocaleString()} · cost model {report.modelVersion}
          {report.classifierVersion ? ` · classifier ${report.classifierVersion}` : ""}. Reports are kept as they were written.
        </p>
      </header>

      <section aria-labelledby="priorities-title">
        <h3 id="priorities-title" className="mb-2 font-semibold">Next week&apos;s priorities</h3>
        {r.priorities.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No costly mistake type stands out yet. <Link to="/sessions" className="text-primary hover:underline">Keep up today&apos;s session</Link>.
          </p>
        ) : (
          <ol className="space-y-2">
            {r.priorities.map((p, i) => {
              const link = priorityLink(p);
              return (
                <li key={p.type} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <div>
                    <p className="font-medium">{i + 1}. {typeLabel(p.type)}</p>
                    <p className="text-sm text-muted-foreground">{costInWords(p.pointsPerGame)}</p>
                  </div>
                  <Link to={link.to} className={buttonVariants({ variant: i === 0 ? "primary" : "secondary", size: "sm" })}>
                    {link.label} →
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section aria-labelledby="week-title">
        <h3 id="week-title" className="mb-2 font-semibold">The week</h3>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <li className="rounded-lg border p-3">
            <p className="font-medium">{games} {games === 1 ? "game" : "games"}</p>
            <p className="text-muted-foreground">
              {Object.entries(r.gamesByTimeClass).map(([tc, n]) => `${n} ${tc} (${Math.round((100 * n) / games)}%)`).join(", ") || "No games played."}
            </p>
          </li>
          {r.review && (
            <li className="rounded-lg border p-3">
              <p className="font-medium">
                Serious games reviewed: {r.review.seriousReviewed} of {r.review.seriousGames}
              </p>
              <p className="text-muted-foreground">
                {r.review.selfReviews === 0
                  ? "No self-reviews this week."
                  : `${r.review.selfReviews} self-review${r.review.selfReviews === 1 ? "" : "s"}: you found ${r.review.turningPointsFound} of ${r.review.turningPointsTotal} turning points.`}
                {r.review.seriousGames > r.review.seriousReviewed && (
                  <> <Link to="/games?tab=review" className="text-primary hover:underline">Review the rest →</Link></>
                )}
              </p>
            </li>
          )}
          <li className="rounded-lg border p-3">
            <p className="font-medium">{r.practice.attempts} puzzles practised</p>
            <p className="text-muted-foreground">{r.practice.solved} solved</p>
          </li>
          {r.ratings.map((rt) => (
            <li key={rt.timeClass} className="rounded-lg border p-3">
              <p className="font-medium capitalize">{rt.timeClass}: {rt.to ?? "—"} ({signed(rt.change)})</p>
              <p className="text-muted-foreground">from {rt.from ?? "—"} over {rt.games} games</p>
            </li>
          ))}
          <li className="rounded-lg border p-3">
            <p className="font-medium">
              Won positions converted: {r.conversion.converted} of {r.conversion.winningGames}
            </p>
            <p className="text-muted-foreground">
              Lost positions saved: {r.conversion.saved} of {r.conversion.losingGames}
              {r.timeTroubleMovesPct !== null ? ` · ${r.timeTroubleMovesPct}% of moves in time trouble` : ""}
            </p>
          </li>
        </ul>
      </section>

      <section aria-labelledby="top-costs-title">
        <h3 id="top-costs-title" className="mb-1 font-semibold">What cost you the most</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          Over your last {r.windowGames} {r.scope === "serious" ? "rapid and daily" : ""} games when the report was saved.
        </p>
        {r.topCosts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No mistakes to price yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {r.topCosts.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="flex-1 font-medium">{typeLabel(c.key)}</span>
                <span className="tabular-nums text-muted-foreground">{c.pointsPerGame.toFixed(2)} points per game</span>
                <span className={MOVEMENT_CLASS[c.movement]}>{movementText(c)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}

/** Weekly reports (Phase 13, ADR 0033): stored snapshots of what is costing you rating. */
export default function WeeklyReportsPage() {
  const [params, setParams] = useSearchParams();
  const list = useWeeklyReports();
  const create = useCreateWeeklyReport();
  const markSeen = useMarkWeeklyReportSeen();
  const selectedId = params.get("id") ?? list.data?.[0]?.id ?? null;
  const report = useWeeklyReport(selectedId);
  const { mutate: markSeenMutate } = markSeen;

  const selectedUnseen = list.data?.some((r) => r.id === selectedId && !r.seen) ?? false;
  useEffect(() => {
    if (selectedId && selectedUnseen) markSeenMutate(selectedId);
  }, [selectedId, selectedUnseen, markSeenMutate]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Weekly reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Each week, what cost you the most rating and how it moved. A new report appears after each week with analyzed games.
          </p>
        </div>
        <button
          type="button"
          disabled={create.isPending}
          onClick={() => create.mutate(undefined, { onSuccess: (r) => setParams({ id: r.id }) })}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          {create.isPending ? "Saving…" : "Report on the last 7 days"}
        </button>
      </div>
      {create.isError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">{create.error.message}</p>}

      {list.isPending && <p className="animate-pulse text-sm text-muted-foreground">Loading your reports…</p>}
      {list.isError && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load your reports</p>
          <button type="button" onClick={() => list.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            Try again
          </button>
        </div>
      )}
      {list.data && list.data.length === 0 && (
        <div className="rounded-lg border p-6 text-center text-sm">
          <p className="font-medium">No report yet</p>
          <p className="mt-1 text-muted-foreground">
            Reports are built from your analyzed games. <Link to="/games" className="text-primary hover:underline">Sync your games</Link>, or
            save a report on the last 7 days now.
          </p>
        </div>
      )}
      {list.data && list.data.length > 0 && (
        <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
          <nav aria-label="Reports">
            <ul className="space-y-1">
              {list.data.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-current={r.id === selectedId ? "true" : undefined}
                    onClick={() => setParams({ id: r.id })}
                    className={cn(
                      "w-full rounded-md px-3 py-2 text-left text-sm transition",
                      r.id === selectedId ? "bg-secondary font-medium" : "hover:bg-muted",
                    )}
                  >
                    {periodLabel(r.periodStart, r.periodEnd)}
                    <span className="block text-xs text-muted-foreground">
                      {r.kind === "weekly" ? "Weekly" : "On demand"} · {r.games} games{!r.seen ? " · new" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            {report.isPending && <p className="animate-pulse text-sm text-muted-foreground">Opening the report…</p>}
            {report.isError && <p className="text-sm text-red-700 dark:text-red-400">Could not open this report.</p>}
            {report.data && <ReportView report={report.data} />}
          </div>
        </div>
      )}
    </div>
  );
}
