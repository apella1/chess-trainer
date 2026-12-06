import { useState } from "react";
import { Link } from "react-router-dom";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ChartData from "@/components/ChartData";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useTacticsRating } from "@/hooks/useTacticsRating";
import { motifLabel, motifPractice, OVERALL_MOTIF, overall, ratingText } from "@/lib/tactics";
import { cn } from "@/lib/utils";
import type { TacticsRating } from "@/types/tactics";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Ratings({ data }: { data: TacticsRating }) {
  const [motif, setMotif] = useState(OVERALL_MOTIF);
  const move = overall(data, "move");
  const line = overall(data, "line");
  const motifs = data.ratings.filter((r) => r.mode === "move" && r.motif !== OVERALL_MOTIF).sort((a, b) => b.attempts - a.attempts);
  const points = data.history
    .filter((h) => h.mode === "move" && h.motif === motif)
    .map((h, i) => ({ n: i + 1, at: h.at, rating: h.rating }));

  return (
    <>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Find the move</p>
          <p className="text-2xl font-bold tabular-nums">{move ? ratingText(move) : "—"}</p>
          <p className="text-xs text-muted-foreground">
            {move ? `${move.attempts} rated puzzles` : "Not rated yet"}
            {move?.provisional ? " · provisional until it settles" : ""}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Calculate the line</p>
          <p className="text-2xl font-bold tabular-nums">{line ? ratingText(line) : "—"}</p>
          <p className="text-xs text-muted-foreground">
            {line ? `${line.attempts} rated lines` : "Enter whole lines in a theme's Calculate the line mode."}
          </p>
          {!line && (
            <Link to="/training/themes/mate-in-two" className="text-xs text-primary hover:underline">Calculate a mate in two →</Link>
          )}
        </div>
      </div>

      {move && (
        <div className="rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{motifLabel(motif)} over time</h3>
            <label className="text-xs text-muted-foreground">
              Motif{" "}
              <select
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                className="rounded-md border bg-background px-2 py-1 text-xs"
              >
                <option value={OVERALL_MOTIF}>{motifLabel(OVERALL_MOTIF)}</option>
                {motifs.map((m) => (
                  <option key={m.motif} value={m.motif}>{motifLabel(m.motif)}</option>
                ))}
              </select>
            </label>
          </div>
          {points.length < 2 ? (
            <p className="mt-2 text-xs text-muted-foreground">Solve a few more of these to draw a line.</p>
          ) : (
            <ChartData
              summary={`${motifLabel(motif)} rating from ${points[0].rating} to ${points[points.length - 1].rating} over ${points.length} puzzles`}
              columns={["Date", "Rating"]}
              rows={points.map((p) => [shortDate(p.at), p.rating])}>
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={points} margin={{ top: 5, right: 10, bottom: 5, left: -10 }}>
                <XAxis dataKey="at" tickFormatter={shortDate} tick={{ fontSize: 12 }} interval="preserveStartEnd" />
                <YAxis domain={["dataMin - 25", "dataMax + 25"]} tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip labelFormatter={(v) => shortDate(String(v))} />
                <Line type="monotone" dataKey="rating" stroke="#8b5cf6" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
            </ChartData>
          )}
        </div>
      )}

      {motifs.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="px-3 pt-2 text-left text-sm font-semibold">By motif</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-1 text-left font-medium">Motif</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Rating</th>
                <th scope="col" className="px-3 py-1 text-right font-medium">Puzzles</th>
                <th scope="col" className="px-3 py-1 text-right font-medium"><span className="sr-only">Practice</span></th>
              </tr>
            </thead>
            <tbody>
              {motifs.map((m) => (
                <tr key={m.motif} className="border-t">
                  <td className="px-3 py-1">{motifLabel(m.motif)}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{ratingText(m)}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{m.attempts}</td>
                  <td className="px-3 py-1 text-right">
                    <Link to={motifPractice(m.motif)} aria-label={`Practise ${motifLabel(m.motif)}`} className="text-xs text-primary hover:underline">
                      Practise →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Glicko-2, as Lichess rates puzzles. Only your first try at a puzzle counts, without a hint or a timer. A "?" means
        the rating is still provisional. Selection aims at your rating once {data.minAttempts} puzzles are rated.
      </p>
    </>
  );
}

/** The tactics ratings, overall and per motif, with their history (ADR 0034). */
export default function TacticsRatingSection() {
  const rating = useTacticsRating();
  return (
    <section id="tactics" aria-labelledby="tactics-title" className="mb-8 scroll-mt-20">
      <h2 id="tactics-title" className="mb-3 font-semibold">Tactics rating</h2>
      {rating.isPending && <p className="animate-pulse text-sm text-muted-foreground">Loading your ratings…</p>}
      {rating.isError && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load your tactics rating</p>
          <button type="button" onClick={() => rating.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            Try again
          </button>
        </div>
      )}
      {rating.data && rating.data.ratings.length === 0 && (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          No rated puzzles yet. Your first try at each puzzle, without a hint, counts.{" "}
          <Link to="/train" className="text-primary hover:underline">Solve puzzles on Train</Link>.
        </p>
      )}
      {rating.data && rating.data.ratings.length > 0 && <Ratings data={rating.data} />}
    </section>
  );
}
