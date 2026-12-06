import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ChartData from "@/components/ChartData";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useTrends } from "@/hooks/useDiagnosis";
import { ACCURACY_ROLLING_GAMES, defaultTimeClass, rollingMean, signed } from "@/lib/diagnosis";
import { cn } from "@/lib/utils";
import type { Trends } from "@/types/diagnosis";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Months of conversion shown, newest last. */
const CONVERSION_MONTHS = 6;

function Charts({ trends }: { trends: Trends }) {
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of trends.ratings) c[r.timeClass] = (c[r.timeClass] ?? 0) + 1;
    return c;
  }, [trends.ratings]);
  const [picked, setPicked] = useState<string | null>(null);
  const timeClass = picked ?? defaultTimeClass(counts);

  const ratings = trends.ratings.filter((r) => r.timeClass === timeClass);
  const accuracyGames = trends.accuracy.filter((a) => a.timeClass === timeClass);
  const accuracy = rollingMean(
    accuracyGames.map((a) => a.avgLossPct),
    ACCURACY_ROLLING_GAMES,
  ).map((v, i) => ({ playedAt: accuracyGames[i].playedAt, avgLoss: v }));
  const first = ratings[0];
  const last = ratings[ratings.length - 1];
  const months = trends.conversionByMonth.slice(-CONVERSION_MONTHS);

  return (
    <>
      <div role="group" aria-label="Time control" className="mb-3 flex flex-wrap gap-1.5">
        {Object.keys(counts)
          .sort()
          .map((tc) => (
            <button
              key={tc}
              type="button"
              aria-pressed={tc === timeClass}
              onClick={() => setPicked(tc)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium capitalize transition",
                tc === timeClass ? "bg-secondary text-secondary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {tc} ({counts[tc]})
            </button>
          ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border p-3">
          <h3 className="text-sm font-semibold capitalize">{timeClass} rating</h3>
          {first && last && (
            <p className="text-xs text-muted-foreground">
              {first.rating} → {last.rating} ({signed(last.rating - first.rating)}) over {ratings.length} games
            </p>
          )}
          <ChartData
            summary={first && last ? `${timeClass} rating from ${first.rating} to ${last.rating} over ${ratings.length} games` : `No ${timeClass} games yet`}
            columns={["Date", "Rating"]}
            rows={ratings.map((r) => [shortDate(r.playedAt), r.rating])}>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={ratings} margin={{ top: 5, right: 10, bottom: 5, left: -10 }}>
              <XAxis dataKey="playedAt" tickFormatter={shortDate} tick={{ fontSize: 12 }} interval="preserveStartEnd" />
              <YAxis domain={["dataMin - 25", "dataMax + 25"]} tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip labelFormatter={(v) => shortDate(String(v))} />
              <Line type="monotone" dataKey="rating" stroke="#3b82f6" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
          </ChartData>
        </div>
        <div className="rounded-lg border p-3">
          <h3 className="text-sm font-semibold">Accuracy</h3>
          <p className="text-xs text-muted-foreground">
            Average winning chances lost per move, over your last {ACCURACY_ROLLING_GAMES} games at each point. Lower is better.
          </p>
          {accuracy.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">No analyzed games in this time control yet.</p>
          ) : (
            <ChartData
              summary={`Winning chances lost per move, from ${accuracy[0].avgLoss.toFixed(1)}% to ${accuracy[accuracy.length - 1].avgLoss.toFixed(1)}% over ${accuracy.length} games`}
              columns={["Date", "% lost per move"]}
              rows={accuracy.map((a) => [shortDate(a.playedAt), a.avgLoss.toFixed(1)])}>
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={accuracy} margin={{ top: 5, right: 10, bottom: 5, left: -10 }}>
                <XAxis dataKey="playedAt" tickFormatter={shortDate} tick={{ fontSize: 12 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip labelFormatter={(v) => shortDate(String(v))} />
                <Line type="monotone" dataKey="avgLoss" name="% lost per move" stroke="#f97316" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
            </ChartData>
          )}
        </div>
      </div>
      {months.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="px-3 pt-2 text-left text-sm font-semibold">Won positions converted, by month</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-1 text-left font-medium">Month</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Converted</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Saved</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className="border-t">
                  <td className="px-3 py-1">{m.month}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{m.converted} of {m.winningGames}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{m.saved} of {m.losingGames}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">
            Practise the positions you did not convert or save:{" "}
            <Link to="/training?tab=endgames" className="underline underline-offset-2">play them out against the engine →</Link>
          </p>
        </div>
      )}
    </>
  );
}

/** Rating, accuracy, and conversion over time (ADR 0033 §4–5). */
export default function DiagnosisTrends() {
  const trends = useTrends();
  return (
    <section aria-labelledby="trends-title" className="mb-8">
      <h2 id="trends-title" className="mb-3 font-semibold">Over time</h2>
      {trends.isPending && <p className="animate-pulse text-sm text-muted-foreground">Drawing your trends…</p>}
      {trends.isError && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load your trends</p>
          <button type="button" onClick={() => trends.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            Try again
          </button>
        </div>
      )}
      {trends.data && trends.data.ratings.length === 0 && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          No rated games yet. <Link to="/games" className="text-primary hover:underline">Sync your games</Link> to see your rating over time.
        </p>
      )}
      {trends.data && trends.data.ratings.length > 0 && <Charts trends={trends.data} />}
    </section>
  );
}
