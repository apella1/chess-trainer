import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceLine,
} from "recharts";
import {
  fetchTodayQueue, fetchRecentSessions, fetchTrends,
} from "@/api/sessions";
import { fetchWeaknesses } from "@/api/stats";
import { fetchUsers } from "@/api/users";
import SessionRunner from "@/components/SessionRunner";
import { STORAGE_KEYS } from "@/lib/brand";
import type { PracticeSessionDto } from "@/types/sessions";
import type { TrendPoint } from "@/types/stats";

const TYPE_LABELS: Record<string, string> = {
  hanging_piece: "Hanging Piece",
  missed_fork: "Missed Fork",
  missed_capture: "Missed Capture",
  conversion: "Conversion",
  opening_error: "Opening Error",
  other: "Other",
};

// Colors for the trend chart lines
const TYPE_COLORS: Record<string, string> = {
  hanging_piece: "#ef4444",
  missed_fork: "#f97316",
  missed_capture: "#eab308",
  conversion: "#8b5cf6",
  opening_error: "#06b6d4",
  other: "#94a3b8",
};

/** Number of top weakness types a focused session draws from (Phase 6a). */
const FOCUS_TOP_N = 3;

/** Leitner intervals per box, matching the API's schedule (`docs/data_model.md`). */
const BOX_INTERVALS = ["today", "1 day", "3 days", "8 days", "16 days"];

function label(type: string) {
  return TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

/** A session in progress: its own queue snapshot, so refetches never change it mid-run. */
interface Run {
  id: number;
  focus: string[];
}

/** Per type: rate in the first and last month with data, and whether it is falling. */
function trendDirections(trends: TrendPoint[]) {
  const byType = new Map<string, TrendPoint[]>();
  for (const t of trends) {
    if (t.type === "other") continue;
    byType.set(t.type, [...(byType.get(t.type) ?? []), t]);
  }
  return [...byType.entries()]
    .map(([type, points]) => {
      const sorted = [...points].sort((a, b) => a.period.localeCompare(b.period));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      return { type, first, last, delta: last.ratePerHundred - first.ratePerHundred };
    })
    .filter((d) => d.first.period !== d.last.period)
    .sort((a, b) => a.delta - b.delta);
}

export default function SessionsPage() {
  const storedUsername = localStorage.getItem(STORAGE_KEYS.username) ?? "";
  const [username, setUsername] = useState(storedUsername);
  const [run, setRun] = useState<Run | null>(null);

  const usersQuery = useQuery({ queryKey: ["users"], queryFn: fetchUsers, staleTime: 60_000 });

  const queueQuery = useQuery({
    queryKey: ["today-queue", username],
    queryFn: () => fetchTodayQueue(username),
    enabled: username.length > 0 && run === null,
  });

  const runQuery = useQuery({
    queryKey: ["session-run", username, run?.id],
    queryFn: () => fetchTodayQueue(username, run!.focus),
    enabled: username.length > 0 && run !== null,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const weaknessesQuery = useQuery({
    queryKey: ["weaknesses", username, "all"],
    queryFn: () => fetchWeaknesses(username),
    enabled: username.length > 0,
  });

  const sessionsQuery = useQuery({
    queryKey: ["recent-sessions", username],
    queryFn: () => fetchRecentSessions(username),
    enabled: username.length > 0,
  });

  const trendsQuery = useQuery({
    queryKey: ["trends", username],
    queryFn: () => fetchTrends(username, 6),
    enabled: username.length > 0,
  });

  const selectUser = (name: string) => {
    localStorage.setItem(STORAGE_KEYS.username, name);
    setUsername(name);
    setRun(null);
  };

  const startSession = (focus: string[] = []) => setRun({ id: Date.now(), focus });

  // ── Running a session ──────────────────────────────────────────────────
  if (run) {
    if (runQuery.isPending) {
      return (
        <div className="mx-auto max-w-xl px-4 py-12">
          <p className="animate-pulse text-sm text-muted-foreground">Preparing your session…</p>
        </div>
      );
    }
    if (runQuery.isError || runQuery.data.puzzles.length === 0) {
      return (
        <div className="mx-auto max-w-xl px-4 py-12">
          <div className="rounded-lg border p-6 text-center">
            <p className="font-medium">
              {runQuery.isError ? "Could not load the session" : "No puzzles to practice right now"}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {runQuery.isError
                ? "Check that the API is running."
                : run.focus.length > 0
                  ? "There are no puzzles for your top weaknesses yet. Try a normal session."
                  : "Sync and analyze more games to get new puzzles."}
            </p>
            <div className="mt-4 flex justify-center gap-4 text-sm">
              <button onClick={() => setRun(null)} className="text-primary underline-offset-2 hover:underline">
                Back to Sessions
              </button>
              <Link to="/games" className="text-muted-foreground underline-offset-2 hover:underline">Games</Link>
            </div>
          </div>
        </div>
      );
    }
    return (
      <SessionRunner
        key={run.id}
        username={username}
        puzzles={runQuery.data.puzzles}
        focusTypes={runQuery.data.focusTypes}
        onClose={() => setRun(null)}
        onNextSession={() => startSession(run.focus)}
      />
    );
  }

  // ── Overview ───────────────────────────────────────────────────────────
  const queue = queueQuery.data;
  const focusTypes = (weaknessesQuery.data?.weaknesses ?? [])
    .map((w) => w.type)
    .filter((t) => t !== "other")
    .slice(0, FOCUS_TOP_N);

  // Build trend chart data: one row per period with a key per mistake type
  const trends = trendsQuery.data?.trends ?? [];
  const trendData = (() => {
    const periods = [...new Set(trends.map((t) => t.period))].sort();
    return periods.map((period) => {
      const row: Record<string, string | number> = { period };
      trends
        .filter((t) => t.period === period)
        .forEach((t) => { row[t.type] = t.ratePerHundred; });
      return row;
    });
  })();
  const trendTypes = [...new Set(trends.map((t) => t.type))].filter((t) => t !== "other");
  const directions = trendDirections(trends);

  const boxTotal = queue?.boxes.reduce((sum, b) => sum + b.count, 0) ?? 0;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Sessions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Daily practice, your review schedule, and weakness trends</p>
      </div>

      {/* Account picker */}
      {(usersQuery.data?.length ?? 0) > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Account:</span>
          {usersQuery.data!.map((u) => (
            <button key={u.username} onClick={() => selectUser(u.username)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                u.username === username
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}>
              {u.username}
            </button>
          ))}
        </div>
      )}

      {!username && (
        <div className="rounded-lg border p-6 text-center text-sm">
          <p className="font-medium">Select an account to see your practice</p>
          <p className="mt-2 text-muted-foreground">
            No accounts yet? <Link to="/games" className="text-primary underline-offset-2 hover:underline">Sync your games</Link> first.
          </p>
        </div>
      )}

      {username && queueQuery.isPending && (
        <p className="mb-6 animate-pulse text-sm text-muted-foreground">Loading today's practice…</p>
      )}

      {username && queueQuery.isError && (
        <div className="mb-6 rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load today's practice</p>
          <button onClick={() => queueQuery.refetch()} className="mt-2 text-primary underline-offset-2 hover:underline">
            Try again
          </button>
        </div>
      )}

      {/* Today's queue */}
      {queue && (
        <div className="mb-6 rounded-lg border p-4">
          <h2 className="mb-3 font-semibold">Today's Practice</h2>
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-2xl font-bold">{queue.dueReviews}</span>
              <p className="text-muted-foreground">Due reviews</p>
            </div>
            <div>
              <span className="text-2xl font-bold">{queue.newPuzzles}</span>
              <p className="text-muted-foreground">New puzzles</p>
            </div>
            <div>
              <span className="text-2xl font-bold">{queue.streakDays}</span>
              <p className="text-muted-foreground">Day streak</p>
            </div>
          </div>

          {queue.puzzleIds.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={() => startSession()}
                className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
              >
                Start Session → {queue.puzzleIds.length} puzzles
              </button>
              {focusTypes.length > 0 && (
                <button
                  onClick={() => startSession(focusTypes)}
                  className="rounded-lg border px-4 py-2 text-sm font-medium transition hover:bg-muted"
                >
                  Focus on top weaknesses: <span className="capitalize">{focusTypes.map(label).join(", ")}</span>
                </button>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              All caught up! Come back tomorrow for new reviews, or{" "}
              <Link to="/games" className="text-primary underline-offset-2 hover:underline">sync new games</Link>{" "}
              for new puzzles.
            </p>
          )}
        </div>
      )}

      {/* Review schedule */}
      {queue && (
        <div className="mb-6 rounded-lg border p-4">
          <h2 className="mb-1 font-semibold">Review Schedule</h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Puzzles you have attempted, by Leitner box. Solving moves a puzzle up a box, and failing sends it back to box 1.
          </p>
          {boxTotal > 0 ? (
            <div className="grid grid-cols-5 gap-2 text-center text-sm">
              {queue.boxes.map((b) => (
                <div key={b.box} className="rounded-md bg-muted p-2">
                  <p className="text-lg font-bold">{b.count}</p>
                  <p className="text-xs text-muted-foreground">Box {b.box}</p>
                  <p className="text-xs text-muted-foreground">{BOX_INTERVALS[b.box - 1]}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Start a session to put puzzles on your schedule.</p>
          )}
        </div>
      )}

      {/* Trend chart */}
      {username && (
        <div className="mb-6 rounded-lg border p-4">
          <h2 className="mb-1 font-semibold">Weakness Trends</h2>
          <p className="mb-3 text-xs text-muted-foreground">Mistakes per 100 of your moves, by month</p>
          {trendsQuery.isError && <p className="text-sm text-muted-foreground">Could not load trends.</p>}
          {trendsQuery.isSuccess && trendData.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Trends appear once you have analyzed games. <Link to="/games" className="text-primary underline-offset-2 hover:underline">Go to Games</Link>
            </p>
          )}
          {trendData.length > 0 && (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={trendData} margin={{ top: 5, right: 10, bottom: 5, left: -15 }}>
                  <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip
                    content={({ active, payload, label: period }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="rounded border bg-background px-2 py-1.5 text-xs shadow">
                          <p className="font-medium">{period}</p>
                          {payload.map((p) => (
                            <p key={String(p.dataKey)} style={{ color: p.stroke }}>
                              {label(p.dataKey as string)}: {p.value}/100
                            </p>
                          ))}
                        </div>
                      );
                    }}
                  />
                  <Legend formatter={(value) => label(value)} wrapperStyle={{ fontSize: 10 }} />
                  <ReferenceLine y={0} stroke="#e2e8f0" />
                  {trendTypes.map((type) => (
                    <Line
                      key={type}
                      type="monotone"
                      dataKey={type}
                      stroke={TYPE_COLORS[type] ?? "#94a3b8"}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 3 }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
              {directions.length > 0 && (
                <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
                  {directions.map((d) => (
                    <li key={d.type} className="flex items-center justify-between rounded bg-muted px-2 py-1">
                      <span className="capitalize">{label(d.type)}</span>
                      <span className={d.delta < 0 ? "text-green-600" : d.delta > 0 ? "text-red-600" : "text-muted-foreground"}>
                        {d.delta < 0 ? "↓ falling" : d.delta > 0 ? "↑ rising" : "→ flat"}{" "}
                        <span className="text-muted-foreground">
                          {d.first.ratePerHundred} → {d.last.ratePerHundred} ({d.first.period} to {d.last.period})
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {/* Recent sessions */}
      {username && (
        <div>
          <h2 className="mb-3 font-semibold">Recent Sessions</h2>
          {sessionsQuery.isError && <p className="text-sm text-muted-foreground">Could not load session history.</p>}
          {sessionsQuery.isSuccess && sessionsQuery.data.length === 0 && (
            <p className="text-sm text-muted-foreground">No sessions in the last 14 days. Start one above.</p>
          )}
          <div className="space-y-2">
            {(sessionsQuery.data ?? []).map((s: PracticeSessionDto) => (
              <div key={s.id} className="flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm">
                <div>
                  <span>{new Date(s.startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                  {s.focusTypes.length > 0 && (
                    <span className="ml-2 text-xs text-muted-foreground capitalize">
                      Focus: {s.focusTypes.map(label).join(", ")}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4 text-right">
                  <span>{s.puzzlesSolved}/{s.puzzlesTotal} solved</span>
                  {s.successRate != null && (
                    <span className={`font-medium ${
                      s.successRate >= 70 ? "text-green-600" :
                      s.successRate >= 50 ? "text-amber-600" : "text-red-600"
                    }`}>
                      {s.successRate}%
                    </span>
                  )}
                  {s.durationMs != null && (
                    <span className="text-muted-foreground text-xs">
                      {Math.max(1, Math.round(s.durationMs / 60000))}m
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          {(sessionsQuery.data?.length ?? 0) > 0 && (
            <p className="mt-3 text-sm">
              <Link to="/weaknesses" className="text-primary underline-offset-2 hover:underline">See your weaknesses →</Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
