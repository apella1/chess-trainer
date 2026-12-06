import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceLine,
} from "recharts";
import ChartData from "@/components/ChartData";
import {
  fetchTodayQueue, fetchRecentSessions, fetchTrends,
} from "@/api/sessions";
import { fetchWeaknesses } from "@/api/stats";
import SessionRunner from "@/components/SessionRunner";
import TrainingTodayCard from "@/components/TrainingTodayCard";
import PlanProgressBanner from "@/components/PlanProgressBanner";
import PlayerContext from "@/components/PlayerContext";
import { usePlayer } from "@/hooks/usePlayer";
import { runFromParams, type Run } from "@/lib/sessionRuns";
import { CALIBRATION_BAND, DRILL_TIME_LIMIT_MS, TIME_PRESSURE_TAG } from "@/lib/drills";
import { trendDirections, trendRows, trendTypes } from "@/lib/trends";
import type { PracticeSessionDto } from "@/types/sessions";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";
import { typeLabel } from "@/lib/mistakeTypes";
import { useProgress } from "@/hooks/useProgress";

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

const label = typeLabel;

export default function SessionsPage() {
  const username = usePlayer();
  const [searchParams, setSearchParams] = useSearchParams();
  const [run, setRunState] = useState<Run | null>(() => runFromParams(searchParams));
  // Leaving a linked session drops its parameters, so a reload shows the overview.
  const setRun = (next: Run | null) => {
    setRunState(next);
    if (next === null && [...searchParams.keys()].length > 0) setSearchParams({}, { replace: true });
  };

  const queueQuery = useQuery({
    queryKey: ["today-queue", username],
    queryFn: () => fetchTodayQueue(username),
    enabled: username.length > 0 && run === null,
  });

  const runQuery = useQuery({
    queryKey: ["session-run", username, run?.id],
    queryFn: () => fetchTodayQueue(username, run!.focus, run!.tag, run!.gameId),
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

  // Progress is about the account's own player (ADR 0026): its focus order applies only there.
  const progressQuery = useProgress();

  const sessionsQuery = useQuery({
    queryKey: ["recent-sessions"],
    queryFn: fetchRecentSessions,
  });

  const trendsQuery = useQuery({
    queryKey: ["trends", username],
    queryFn: () => fetchTrends(username, 6),
    enabled: username.length > 0,
  });

  const startSession = (focus: string[] = []) => setRun({ id: Date.now(), focus });
  const startDrill = (drill: { focus?: string[]; tag?: string; label: string }) =>
    setRun({ id: Date.now(), focus: drill.focus ?? [], tag: drill.tag, timeLimitMs: DRILL_TIME_LIMIT_MS, label: drill.label });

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
                : run.gameId
                  ? "None of this game's puzzles are due or new right now. Puzzles you have already solved come back when they are due, and some mistakes do not make good puzzles."
                : run.timeLimitMs
                  ? "No puzzles for this drill are due or new right now. Try another drill, or come back after your due reviews."
                  : run.focus.length > 0
                  ? "There are no puzzles for your top weaknesses yet. Try a normal session."
                  : "Sync and analyze more games to get new puzzles."}
            </p>
            {!runQuery.isError && !run.gameId && (
              <p className="mt-2 text-sm text-muted-foreground">
                Meanwhile, study an opening or a theme in <Link to="/training" className="text-primary underline-offset-2 hover:underline">Training</Link>.
              </p>
            )}
            <div className="mt-4 flex justify-center gap-4 text-sm">
              <button onClick={() => setRun(null)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                Back to Sessions
              </button>
              {run.gameId
                ? <Link to={`/games/${run.gameId}`} className="text-muted-foreground underline-offset-2 hover:underline">Back to the game</Link>
                : <Link to="/games" className="text-muted-foreground underline-offset-2 hover:underline">Games</Link>}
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
        // A tag drill records its tag with the focus types, so history shows what was drilled.
        focusTypes={runQuery.data.tag ? [...runQuery.data.focusTypes, runQuery.data.tag] : runQuery.data.focusTypes}
        onClose={() => setRun(null)}
        onNextSession={() => setRun({ ...run, id: Date.now() })}
        timeLimitMs={run.timeLimitMs}
        label={run.label}
      />
    );
  }

  // ── Overview ───────────────────────────────────────────────────────────
  const queue = queueQuery.data;
  const weaknessTypes = (weaknessesQuery.data?.weaknesses ?? [])
    .map((w) => w.type)
    .filter((t) => t !== "other");
  const ownProgress = progressQuery.data?.username === username ? progressQuery.data : undefined;
  // Priority types first (they persist after practice, or are hard in puzzles), then by recent rate.
  const focusTypes = (ownProgress?.focusOrder.length ? ownProgress.focusOrder : weaknessTypes).slice(0, FOCUS_TOP_N);
  const priorityTypes = queue?.priorityTypes ?? [];
  const calibration = queue?.calibration;

  // One row per analyzed month; a type missing from a month is a 0 rate there (lib/trends).
  const trends = trendsQuery.data?.trends ?? [];
  const trendData = trendRows(trends);
  const chartTypes = trendTypes(trends);
  const directions = trendDirections(trends);

  const boxTotal = queue?.boxes.reduce((sum, b) => sum + b.count, 0) ?? 0;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Sessions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Daily practice, your review schedule, and weakness trends</p>
      </div>

      <PlayerContext />

      {!username && <p className="mb-6 animate-pulse text-sm text-muted-foreground">Loading…</p>}

      {username && queueQuery.isPending && (
        <p className="mb-6 animate-pulse text-sm text-muted-foreground">Loading today's practice…</p>
      )}

      {username && queueQuery.isError && (
        <div className="mb-6 rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load today's practice</p>
          <button onClick={() => queueQuery.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3")}>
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

          {calibration && (
            <p className="mt-3 text-xs text-muted-foreground">
              {calibration.targetDifficulty != null && calibration.recentSuccessRate != null
                ? <>New puzzles are calibrated to your last {calibration.recentAttempts}: you solved{" "}
                    <span className="font-medium text-foreground">{Math.round(calibration.recentSuccessRate * 100)}%</span>,
                    {calibration.recentSuccessRate < CALIBRATION_BAND.low
                      ? " so they get easier"
                      : calibration.recentSuccessRate > CALIBRATION_BAND.high
                        ? " so they get harder"
                        : " which is on target"}
                    {" "}(target {Math.round(CALIBRATION_BAND.low * 100)}–{Math.round(CALIBRATION_BAND.high * 100)}%).</>
                : <>Difficulty calibration starts after a few attempts (target {Math.round(CALIBRATION_BAND.low * 100)}–{Math.round(CALIBRATION_BAND.high * 100)}% solved).</>}
            </p>
          )}

          {queue.puzzleIds.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={() => startSession()}
                className={buttonVariants({ size: "md" })}
              >
                Start Session → {queue.puzzleIds.length} puzzles
              </button>
              {focusTypes.length > 0 && (
                <button
                  onClick={() => startSession(focusTypes)}
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  Focus on top weaknesses: <span className="capitalize">{focusTypes.map(label).join(", ")}</span>
                </button>
              )}
            </div>
          ) : null}
          {queue.puzzleIds.length > 0 && priorityTypes.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Includes extra new puzzles for <span className="font-medium text-foreground">{priorityTypes.map(label).join(", ")}</span>:
              {" "}it persists in your games after practice, or its recent puzzles were hard.{" "}
              <Link to="/progress" className="text-primary underline-offset-2 hover:underline">See your progress</Link>
            </p>
          ) : null}
          {queue.puzzleIds.length > 0 ? null : (
            <p className="mt-3 text-sm text-muted-foreground">
              All caught up! Come back tomorrow for new reviews,{" "}
              <Link to="/games" className="text-primary underline-offset-2 hover:underline">sync new games</Link>{" "}
              for new puzzles, or study in{" "}
              <Link to="/training" className="text-primary underline-offset-2 hover:underline">Training</Link>.
            </p>
          )}
        </div>
      )}

      {/* Beyond your own games: the training ground's suggestion (ADR 0024) */}
      {username && <PlanProgressBanner className="mb-4" />}
      {username && <TrainingTodayCard className="mb-6" />}

      {/* Timed drills */}
      {queue && (
        <div className="mb-6 rounded-lg border p-4">
          <h2 className="mb-1 font-semibold">Timed Drills</h2>
          <p className="mb-3 text-xs text-muted-foreground">
            {DRILL_TIME_LIMIT_MS / 1000} seconds per puzzle. Running out of time counts as a miss, so
            the puzzle comes back in box 1.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => startDrill({ tag: TIME_PRESSURE_TAG, label: "Drill: time pressure" })}
              className={buttonVariants({ size: "md" })}
            >
              ⏱ Time-pressure drill
            </button>
            {weaknessTypes.length > 0 && <span className="ml-2 text-xs text-muted-foreground">or drill a type:</span>}
            {weaknessTypes.map((t) => (
              <button
                key={t}
                onClick={() => startDrill({ focus: [t], label: `Drill: ${label(t)}` })}
                className="rounded-full border px-3 py-1 text-xs font-medium capitalize transition hover:bg-muted"
              >
                {label(t)}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            The time-pressure drill uses puzzles from moves you made with little time left on the clock.
          </p>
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
              <ChartData
                summary={`Mistakes per 100 moves by month, ${trendData[0].period} to ${trendData[trendData.length - 1].period}, for ${chartTypes.map(label).join(", ")}`}
                columns={["Month", ...chartTypes.map(label)]}
                rows={trendData.map((row) => [row.period, ...chartTypes.map((t) => (row as Record<string, unknown>)[t] as number ?? "–")])}>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={trendData} margin={{ top: 5, right: 10, bottom: 5, left: -15 }}>
                  <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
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
                  <Legend formatter={(value) => label(value)} wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine y={0} stroke="#e2e8f0" />
                  {chartTypes.map((type) => (
                    <Line
                      key={type}
                      type="monotone"
                      dataKey={type}
                      stroke={TYPE_COLORS[type] ?? "#94a3b8"}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 3 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
              </ChartData>
              {directions.length > 0 && (
                <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
                  {directions.map((d) => (
                    <li key={d.type} className="flex items-center justify-between rounded bg-muted px-2 py-1">
                      <span className="capitalize">{label(d.type)}</span>
                      <span className={d.delta < 0 ? "text-green-700 dark:text-green-400" : d.delta > 0 ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}>
                        {d.delta < 0 ? "↓ falling" : d.delta > 0 ? "↑ rising" : "→ flat"}{" "}
                        <span className="text-muted-foreground">
                          {d.firstRate} → {d.lastRate} ({d.firstPeriod} to {d.lastPeriod})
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
                      s.successRate >= 70 ? "text-green-700 dark:text-green-400" :
                      s.successRate >= 50 ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400"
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
