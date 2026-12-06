import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceDot } from "recharts";
import ChartData from "@/components/ChartData";
import { moveLabel } from "@/lib/moves";
import type { MoveWithEval } from "@/types/games";

/**
 * Win probability chart — shows the evaluation from the mover's perspective
 * at each ply. The y-axis is 0-100 (win probability). Drops indicate mistakes.
 *
 * The values are from the mover's perspective, so we flip the sign for
 * alternating plies to show a White-perspective chart (positive = White winning).
 */
/** [highlightPlies]: plies drawn as dots on the line, such as the turning points (ADR 0036). */
export default function EvalChart({ moves, highlightPlies = [] }: { moves: MoveWithEval[]; highlightPlies?: number[] }) {
  // Convert mover-perspective win% to White-perspective for display
  // Even plies (Black to move): show 100 - winPctAfter to flip perspective
  const data = moves.map((m) => {
    const wp = m.winPctAfter ?? 50;
    // winPctAfter is from the mover's perspective after the move.
    // For display from White's perspective:
    // - White's moves (odd ply): wp is from White's perspective → use wp
    // - Black's moves (even ply): wp is from Black's perspective → use 100 - wp
    const whitePerspective = m.color === "white" ? wp : 100 - wp;
    return {
      ply: m.ply,
      winPct: Math.round(whitePerspective * 10) / 10,
      san: m.san,
      classification: m.classification,
    };
  });

  const summary = evalSummary(data);
  return (
    <div className="rounded-lg border p-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Win Probability
      </h3>
      <ChartData summary={summary} columns={["Move", "White's winning chances"]}
        rows={data.map((d) => [moveLabel(d.ply, d.san), `${d.winPct}%`])}>
      <ResponsiveContainer width="100%" height={180}>
        <LineChart data={data} margin={{ top: 5, right: 10, bottom: 5, left: -20 }}>
          <XAxis dataKey="ply" tick={{ fontSize: 12 }} interval="preserveStartEnd" />
          <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} ticks={[0, 50, 100]} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload;
              return (
                <div className="rounded border bg-background px-2 py-1 text-xs shadow">
                  <p>{d.ply}. {d.san}</p>
                  <p className="text-muted-foreground">Win%: {d.winPct}</p>
                  {d.classification && d.classification !== "best" && d.classification !== "good" && (
                    <p className="capitalize text-orange-700 dark:text-orange-400">{d.classification}</p>
                  )}
                </div>
              );
            }}
          />
          <ReferenceLine y={50} stroke="#94a3b8" strokeDasharray="3 3" />
          {data.filter((d) => highlightPlies.includes(d.ply)).map((d) => (
            <ReferenceDot key={d.ply} x={d.ply} y={d.winPct} r={4} fill="#ef4444" stroke="none" />
          ))}
          <Line
            type="monotone"
            dataKey="winPct"
            stroke="#3b82f6"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
      </ChartData>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>↑ Above 50%: White is winning</span>
        <span>↓ Below 50%: Black is winning</span>
      </div>
    </div>
  );
}

/** "White's winning chances over 40 moves: 50% at the start, 12% at the end; highest 71% after 14. Nf5." */
function evalSummary(data: { ply: number; winPct: number; san: string }[]): string {
  if (data.length === 0) return "No moves to chart.";
  const hi = data.reduce((a, b) => (b.winPct > a.winPct ? b : a));
  const lo = data.reduce((a, b) => (b.winPct < a.winPct ? b : a));
  const last = data[data.length - 1];
  return `White's winning chances over ${data.length} moves: ${last.winPct}% at the end, `
    + `highest ${hi.winPct}% after ${moveLabel(hi.ply, hi.san)}, lowest ${lo.winPct}% after ${moveLabel(lo.ply, lo.san)}.`;
}
