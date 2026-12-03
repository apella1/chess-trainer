import { Link } from "react-router-dom";
import DiagnosisTrends from "@/components/DiagnosisTrends";
import TacticsRatingSection from "@/components/TacticsRatingSection";
import { useProgress, useRecommendations } from "@/hooks/useProgress";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { typeLabel } from "@/lib/mistakeTypes";
import { accuracy, comparisonText, describeRecommendation } from "@/lib/progress";
import { cn } from "@/lib/utils";
import type { EvidenceGame, Gates, ProgressReport, WeaknessProgress } from "@/types/progress";

const DIRECTION_BADGE: Record<string, { label: string; className: string }> = {
  fewer: { label: "Fewer since practice", className: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  more: { label: "More since practice", className: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" },
  no_clear_change: { label: "No clear change", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  not_enough_data: { label: "Not enough data yet", className: "bg-muted text-muted-foreground" },
};

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—";

function EvidenceGames({ games }: { games: EvidenceGame[] }) {
  if (games.length === 0) return null;
  return (
    <ul className="mt-2 space-y-0.5 text-xs" aria-label="Based on these games">
      {games.map((g) => (
        <li key={`${g.gameId}-${g.ply}`}>
          <Link to={`/games/${g.gameId}${g.ply ? `?ply=${g.ply}` : ""}`} className="text-primary underline-offset-2 hover:underline">
            {g.player} vs {g.opponent ?? "?"}, {date(g.playedAt)}{g.ply ? `, move ${Math.ceil(g.ply / 2)}` : ""}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RecommendationsSection() {
  const recs = useRecommendations();
  return (
    <section aria-labelledby="recs-title" className="mb-8">
      <h2 id="recs-title" className="mb-3 font-semibold">Recommended for you</h2>
      {recs.isPending && <p className="animate-pulse text-sm text-muted-foreground">Looking at your games…</p>}
      {recs.isError && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load recommendations</p>
          <button type="button" onClick={() => recs.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>Try again</button>
        </div>
      )}
      {recs.data && recs.data.recommendations.length === 0 && (
        <div className="rounded-lg border p-4 text-sm text-muted-foreground">
          No recommendation yet: each one needs evidence from your games or puzzles (for example 3 mistakes of one kind in
          your last 20 games). <Link to="/games" className="text-primary hover:underline">Sync and analyze more games</Link>,
          or meanwhile study in <Link to="/training" className="text-primary hover:underline">Training</Link>.
        </div>
      )}
      {recs.data && recs.data.recommendations.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {recs.data.recommendations.map((r, i) => {
            const view = describeRecommendation(r);
            return (
              <li key={`${r.kind}-${r.type}-${r.themeId ?? r.courseId ?? r.gameId ?? i}`} className="flex flex-col rounded-lg border p-4">
                <h3 className="font-medium">{view.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{view.because}</p>
                <EvidenceGames games={r.evidence.games} />
                <Link to={view.to} className={cn(buttonVariants({ variant: i === 0 ? "primary" : "secondary", size: "sm" }), "mt-3 self-start")}>
                  {view.action} →
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PractisedCard({ w, gates }: { w: WeaknessProgress; gates: Gates }) {
  const badge = DIRECTION_BADGE[w.direction];
  const acc = accuracy(w);
  return (
    <li className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{typeLabel(w.type)}</h3>
        {badge && <span className={cn("rounded-full px-2 py-0.5 text-xs", badge.className)}>{badge.label}</span>}
        {(w.persistent || w.struggling) && (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">Extra practice</span>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Practised since {date(w.practiceStartedAt)} · {w.attempts} puzzle attempts</p>
      {w.baseline && w.since && (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Before practice (baseline)</dt>
            <dd><span className="text-lg font-semibold tabular-nums">{w.baseline.ratePerHundred.toFixed(2)}</span> per 100 moves</dd>
            <dd className="text-xs text-muted-foreground">{w.baseline.mistakes} in {w.baseline.games} games, {w.baseline.moves} moves</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Since practice began</dt>
            <dd><span className="text-lg font-semibold tabular-nums">{w.since.ratePerHundred.toFixed(2)}</span> per 100 moves</dd>
            <dd className="text-xs text-muted-foreground">{w.since.mistakes} in {w.since.games} games, {w.since.moves} moves</dd>
          </div>
        </dl>
      )}
      <p className="mt-3 text-sm">{comparisonText(w, gates)}</p>
      {w.persistent && <p className="mt-1 text-xs text-muted-foreground">It persists after practice, so your daily sessions include extra puzzles of this kind.</p>}
      {w.struggling && (
        <p className="mt-1 text-xs text-muted-foreground">
          You solved {acc}% of your last {w.recentAttempts} puzzles of this kind, so your daily sessions include extra ones.
        </p>
      )}
      <Link to={`/sessions?focus=${w.type}`} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3 inline-flex")}>
        Practise {typeLabel(w.type)} →
      </Link>
    </li>
  );
}

function Correlation({ report }: { report: ProgressReport }) {
  const rows = report.weaknesses.filter((w) => w.recentAttempts > 0);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="corr-title" className="mb-8">
      <h2 id="corr-title" className="font-semibold">Puzzles next to games</h2>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">
        Correlation, not cause: these numbers sit side by side, and many things besides practice change how you play.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Mistake type</th>
              <th scope="col" className="px-3 py-2 font-medium">Puzzles solved (recent)</th>
              <th scope="col" className="px-3 py-2 font-medium">In games: before practice</th>
              <th scope="col" className="px-3 py-2 font-medium">Since practice</th>
              <th scope="col" className="px-3 py-2 font-medium">Last {report.gates.recentGames} games</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.type} className="border-t">
                <th scope="row" className="px-3 py-2 text-left font-medium">{typeLabel(w.type)}</th>
                <td className="px-3 py-2 tabular-nums">{w.recentSolved} of {w.recentAttempts} ({accuracy(w)}%)</td>
                <td className="px-3 py-2 tabular-nums">{w.baseline?.enough ? w.baseline.ratePerHundred.toFixed(2) : "not enough data"}</td>
                <td className="px-3 py-2 tabular-nums">{w.since?.enough ? w.since.ratePerHundred.toFixed(2) : "not enough data"}</td>
                <td className="px-3 py-2 tabular-nums">{w.recent.ratePerHundred.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Rates are mistakes per 100 of your moves.</p>
    </section>
  );
}

function Methodology({ report }: { report: ProgressReport }) {
  const g = report.gates;
  return (
    <details className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">How these numbers are made</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
        <li>Every rate is your mistakes of one kind per 100 of your own moves, so long and short games count fairly.</li>
        <li>
          Practice of a mistake type starts with your first attempt on a puzzle of that type from your games. The baseline is
          your last {g.windowGames} analyzed games before that day; &quot;since practice&quot; is up to {g.windowGames} games after it.
        </li>
        <li>
          A comparison is shown only when both sides have at least {g.minGames} games and {g.minMoves} of your moves. Below that the
          page says &quot;Not enough data yet&quot; and what is missing.
        </li>
        <li>
          &quot;Fewer&quot; or &quot;More&quot; is shown only when a two-proportion test reaches |z| ≥ {g.zThreshold} (about 95%); smaller
          differences read &quot;No clear change&quot;.
        </li>
        <li>
          All games use one classifier version ({report.classifierVersion ?? "none yet"}), so rates are never compared across
          versions.{report.excludedGames > 0 && ` ${report.excludedGames} analyzed games with another version are left out until they are re-derived.`}
        </li>
        <li>
          A type gets extra puzzles in your daily session when it persists after at least {g.minPractice} practice attempts, or
          when you solve under {Math.round(g.strugglingAccuracy * 100)}% of its recent puzzles.
        </li>
        <li>
          These are observations. A change after practice can also come from opponents, time controls, form, or chance; the
          page never claims practice caused it.
        </li>
        <li>Only your own games and your own practice are used; players you follow appear only as examples.</li>
      </ul>
    </details>
  );
}

/** Progress report (Phase 11, ADR 0026): baselines, gated comparisons, and evidence-based recommendations. */
export default function ProgressPage() {
  const progress = useProgress();

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Progress</h1>
        <p className="mt-1 text-sm text-muted-foreground">Whether your games change after you practise a weakness, with the evidence</p>
      </div>

      {progress.isPending && <p className="animate-pulse text-sm text-muted-foreground">Reading your games…</p>}
      {progress.isError && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load your progress</p>
          <button type="button" onClick={() => progress.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>Try again</button>
        </div>
      )}

      {progress.data && progress.data.includedGames === 0 && (
        <div className="rounded-lg border p-6 text-center text-sm">
          <p className="font-medium">No analyzed games yet</p>
          <p className="mt-1 text-muted-foreground">Progress compares your analyzed games before and after you practise. Sync your games first.</p>
          <Link to="/games" className={cn(buttonVariants({ size: "md" }), "mt-4")}>Go to your games →</Link>
        </div>
      )}

      {progress.data && progress.data.includedGames > 0 && (() => {
        const report = progress.data;
        const practised = report.weaknesses.filter((w) => w.practiceStartedAt);
        const notPractised = report.weaknesses.filter((w) => !w.practiceStartedAt);
        return (
          <>
            <p className="mb-6 text-xs text-muted-foreground">
              Your own games as {report.username}: {report.includedGames} analyzed games, classifier version {report.classifierVersion}.
              {report.excludedGames > 0 && ` ${report.excludedGames} games analyzed with an older classifier are left out.`}
            </p>

            <RecommendationsSection />

            <DiagnosisTrends />
            <TacticsRatingSection />

            <section aria-labelledby="practised-title" className="mb-8">
              <h2 id="practised-title" className="mb-3 font-semibold">Since you started practising</h2>
              {practised.length === 0 ? (
                <div className="rounded-lg border p-4 text-sm text-muted-foreground">
                  You have not practised any mistake type yet. Your first puzzle of a type sets its starting point; your games
                  before it become the baseline. <Link to="/sessions" className="text-primary hover:underline">Start today&apos;s session</Link>.
                </div>
              ) : (
                <ul className="grid gap-3">
                  {practised.map((w) => <PractisedCard key={w.type} w={w} gates={report.gates} />)}
                </ul>
              )}
            </section>

            <Correlation report={report} />

            {notPractised.length > 0 && (
              <section aria-labelledby="other-title" className="mb-8">
                <h2 id="other-title" className="mb-1 font-semibold">Not practised yet</h2>
                <p className="mb-3 text-xs text-muted-foreground">Your rate in the last {report.gates.recentGames} games. Practise one to start its comparison.</p>
                <ul className="divide-y rounded-lg border text-sm">
                  {notPractised.map((w) => (
                    <li key={w.type} className="flex flex-wrap items-center gap-3 px-3 py-2">
                      <span className="flex-1 font-medium">{typeLabel(w.type)}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {w.recent.ratePerHundred.toFixed(2)} per 100 moves ({w.recent.mistakes} in {w.recent.games} games)
                      </span>
                      <Link to={`/sessions?focus=${w.type}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>Practise →</Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <Methodology report={report} />
          </>
        );
      })()}
    </div>
  );
}
