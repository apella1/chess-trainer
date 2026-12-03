import { useState } from "react";
import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useDiagnosis } from "@/hooks/useDiagnosis";
import { TIME_PRESSURE_DRILL, costAction, costInWords, costLabel, type CostDimension } from "@/lib/diagnosis";
import { cn } from "@/lib/utils";
import type { CostGroup, Diagnosis } from "@/types/diagnosis";

const DIMENSIONS: { id: CostDimension; label: string }[] = [
  { id: "type", label: "Mistake type" },
  { id: "phase", label: "Phase" },
  { id: "opening", label: "Opening" },
];

/** Groups shown per dimension. */
const SHOWN = 5;

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

function groupsOf(d: Diagnosis, dimension: CostDimension): CostGroup[] {
  return dimension === "type" ? d.byType : dimension === "phase" ? d.byPhase : d.byOpening;
}

function CostRow({ dimension, group, max, first }: { dimension: CostDimension; group: CostGroup; max: number; first: boolean }) {
  const pct = max > 0 ? Math.max(4, Math.round((group.pointsLost / max) * 100)) : 0;
  const action = costAction(dimension, group);
  const label = costLabel(dimension, group.key);
  return (
    <li className="rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{label}</h3>
          <p className="text-sm text-muted-foreground">
            {costInWords(group.pointsPerGame)} ({group.pointsPerGame.toFixed(2)} points per game, {group.mistakes}{" "}
            {group.mistakes === 1 ? "mistake" : "mistakes"} in {group.games} {group.games === 1 ? "game" : "games"})
          </p>
          {group.resultTurningGames > 0 && (
            <p className="mt-0.5 text-sm font-medium text-red-700 dark:text-red-400">
              Turned the result of {group.resultTurningGames} {group.resultTurningGames === 1 ? "game" : "games"}
            </p>
          )}
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-muted" aria-hidden>
            <div className="h-full rounded bg-red-500" style={{ width: `${pct}%` }} />
          </div>
          {group.evidence.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs" aria-label={`Costliest moves: ${label}`}>
              {group.evidence.map((e) => (
                <li key={`${e.gameId}-${e.ply}`}>
                  <Link to={`/games/${e.gameId}?ply=${e.ply}`} className="text-primary underline-offset-2 hover:underline">
                    vs {e.opponent ?? "?"}{e.playedAt ? `, ${date(e.playedAt)}` : ""}, move {Math.ceil(e.ply / 2)} (−{e.pointsLost.toFixed(2)})
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {action && (
          <Link
            to={action.to}
            className={cn(buttonVariants({ variant: first ? "primary" : "secondary", size: "sm" }), "shrink-0")}
            aria-label={`${action.label}: ${label}`}
          >
            {action.label} →
          </Link>
        )}
      </div>
    </li>
  );
}

function ClockAndConversion({ d }: { d: Diagnosis }) {
  const { clock, conversion } = d;
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-lg border p-4 text-sm">
        <h3 className="font-semibold">Your clock</h3>
        {clock.games === 0 ? (
          <p className="mt-1 text-muted-foreground">No clock data in these games yet.</p>
        ) : (
          <>
            <p className="mt-1 text-muted-foreground">
              {clock.timeTroubleMovesPct ?? 0}% of your moves were made with under 10% of your time left; mistakes made then{" "}
              {costInWords(clock.timeTroublePointsPerGame)}.
            </p>
            <p className="mt-1 text-muted-foreground">
              {clock.lossesOnTime} of {clock.losses} losses were on time, and {clock.lossesInTimeTrouble} ended in time trouble.
              Median seconds per move: opening {clock.medianSecondsPerMove.opening ?? "—"}, middlegame{" "}
              {clock.medianSecondsPerMove.middlegame ?? "—"}, endgame {clock.medianSecondsPerMove.endgame ?? "—"}.
            </p>
            {clock.excludedGames > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">{clock.excludedGames} games without a usable clock are left out.</p>
            )}
            <Link to={TIME_PRESSURE_DRILL} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
              Drill under time pressure →
            </Link>
          </>
        )}
      </div>
      <div className="rounded-lg border p-4 text-sm">
        <h3 className="font-semibold">Winning won games</h3>
        {conversion.winningGames === 0 && conversion.losingGames === 0 ? (
          <p className="mt-1 text-muted-foreground">No clearly won or lost positions in these games yet.</p>
        ) : (
          <>
            <p className="mt-1 text-muted-foreground">
              You won {conversion.converted} of {conversion.winningGames} games where you reached a winning position
              {conversion.conversionPct !== null ? ` (${conversion.conversionPct}%)` : ""}.
            </p>
            <p className="mt-1 text-muted-foreground">
              You saved {conversion.saved} of {conversion.losingGames} games where you were clearly losing
              {conversion.savePct !== null ? ` (${conversion.savePct}%)` : ""}.
            </p>
            <Link to="/sessions?focus=conversion" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
              Practise converting →
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/** "Costing you the most" (ADR 0033): the player's mistakes ranked by the points they lose per game. */
export default function CostingYouMost() {
  const diagnosis = useDiagnosis();
  const [dimension, setDimension] = useState<CostDimension>("type");

  return (
    <section aria-labelledby="costs-title" className="mb-8">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="costs-title" className="text-lg font-semibold">Costing you the most</h2>
        <Link to="/reports" className="text-xs font-medium text-primary hover:underline">Weekly reports →</Link>
      </div>
      {diagnosis.isPending && <p className="animate-pulse text-sm text-muted-foreground">Pricing your mistakes…</p>}
      {diagnosis.isError && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load what is costing you rating</p>
          <button type="button" onClick={() => diagnosis.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            Try again
          </button>
        </div>
      )}
      {diagnosis.data && diagnosis.data.games === 0 && (
        <div className="rounded-lg border p-4 text-sm text-muted-foreground">
          Nothing to price yet: this needs analyzed games of your own.{" "}
          <Link to="/games" className="text-primary hover:underline">Sync and analyze your games</Link>.
        </div>
      )}
      {diagnosis.data && diagnosis.data.games > 0 && (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            From your last {diagnosis.data.games}{" "}
            {diagnosis.data.scope === "serious" ? "rapid and daily games" : "games (all time controls: too few rapid games yet)"}.
            One point is a whole win.
          </p>
          <div role="group" aria-label="Group by" className="mb-3 flex flex-wrap gap-1.5">
            {DIMENSIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                aria-pressed={dimension === d.id}
                onClick={() => setDimension(d.id)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition",
                  dimension === d.id ? "bg-secondary text-secondary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {d.label}
              </button>
            ))}
          </div>
          {(() => {
            const groups = groupsOf(diagnosis.data, dimension).slice(0, SHOWN);
            if (groups.length === 0) {
              return <p className="text-sm text-muted-foreground">No mistakes in these games. Keep playing and syncing.</p>;
            }
            const max = Math.max(...groups.map((g) => g.pointsLost));
            return (
              <ol className="space-y-3">
                {groups.map((g, i) => (
                  <CostRow key={g.key} dimension={dimension} group={g} max={max} first={i === 0} />
                ))}
              </ol>
            );
          })()}
          <ClockAndConversion d={diagnosis.data} />
        </>
      )}
    </section>
  );
}
