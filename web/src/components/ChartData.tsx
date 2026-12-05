import { useState, type ReactNode } from "react";

/**
 * A chart's text alternative (WCAG 1.1.1, ADR 0042 §4): the chart is an image named by
 * [summary], and "Show as a table" gives the same numbers for screen readers and anyone who
 * wants them.
 */
export default function ChartData({ summary, columns, rows, children }: {
  summary: string;
  columns: string[];
  rows: (string | number)[][];
  children: ReactNode;
}) {
  // The table is built when opened: a long game has a row per move.
  const [open, setOpen] = useState(false);
  return (
    <figure>
      <div role="img" aria-label={summary}>{children}</div>
      <details className="mt-1 text-xs" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
        {open && <div className="mt-1 max-h-64 overflow-auto">
          <table className="w-full">
            <caption className="sr-only">{summary}</caption>
            <thead className="text-muted-foreground">
              <tr>{columns.map((c) => <th key={c} scope="col" className="px-2 py-1 text-left font-medium">{c}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  {r.map((v, j) => (j === 0
                    ? <th key={j} scope="row" className="px-2 py-0.5 text-left font-normal">{v}</th>
                    : <td key={j} className="px-2 py-0.5 tabular-nums">{v}</td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
      </details>
    </figure>
  );
}
