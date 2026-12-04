import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle } from "lucide-react";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useClearGoal, useGoal, useMarkClosureSeen, usePlan, useSetDailyMinutes, useSetGoal } from "@/hooks/usePlan";
import { AREA_LABEL, FORECAST_LABEL, TIME_CLASS_CHOICES, forecastText, skillTarget, skillValue, tomorrow } from "@/lib/plan";
import { typeLabel } from "@/lib/mistakeTypes";
import { cn } from "@/lib/utils";
import type { Closure, Goal, Plan } from "@/types/plan";

const INPUT =
  "w-full rounded-lg border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

const DAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });

function ClosureBanner({ closures }: { closures: Closure[] }) {
  const seen = useMarkClosureSeen();
  const unseen = closures.filter((c) => c.unseen);
  if (unseen.length === 0) return null;
  return (
    <div className="mb-6 space-y-2">
      {unseen.map((c) => (
        <div key={c.id} role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          {c.reopenedAt ? (
            <p>
              <span className="font-medium">{typeLabel(c.type)} is back</span>: {c.reopenRate?.toFixed(2)} per 100 moves in your
              last 20 games. It is in today&apos;s plan at full weight again.
            </p>
          ) : (
            <p>
              <span className="font-medium">{typeLabel(c.type)} is closed</span>: {c.closeRate.toFixed(2)} per 100 moves in your last
              20 games. The plan spends less time on it; it reopens if it comes back.
            </p>
          )}
          <button type="button" onClick={() => seen.mutate(c.id)} disabled={seen.isPending}
            className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Got it
          </button>
        </div>
      ))}
    </div>
  );
}

function TodayPlan({ plan }: { plan: Plan }) {
  const setMinutes = useSetDailyMinutes();
  return (
    <section aria-labelledby="today-title" className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="today-title" className="text-lg font-semibold">
          Today: {plan.completedItems} of {plan.items.length} done
        </h2>
        <div role="group" aria-label="Minutes a day" className="flex items-center gap-1 text-sm">
          <span className="mr-1 text-muted-foreground">Minutes a day</span>
          {plan.minutesChoices.map((m) => (
            <button key={m} type="button" aria-pressed={plan.minutes === m} disabled={setMinutes.isPending}
              onClick={() => plan.minutes !== m && setMinutes.mutate(m)}
              className={buttonVariants({ variant: plan.minutes === m ? "primary" : "secondary", size: "sm" })}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {setMinutes.isError && <p role="alert" className="mb-2 text-sm text-red-600">{setMinutes.error.message}</p>}
      {plan.complete && (
        <p role="status" className="mb-3 rounded-lg border border-green-600/40 p-3 text-sm">
          Today&apos;s plan is done. Review a <Link to="/games?tab=review" className="text-primary hover:underline">recent game</Link> or come back tomorrow.
        </p>
      )}
      {plan.reviewQueue > 0 && !plan.items.some((i) => i.kind === "game_review") && (
        <p className="mb-3 text-sm text-muted-foreground">
          {plan.reviewQueue} serious {plan.reviewQueue === 1 ? "game is" : "games are"} waiting for your own review.{" "}
          <Link to="/games?tab=review" className="text-primary hover:underline">Review one →</Link>
        </p>
      )}
      <ol className="space-y-2">
        {plan.items.map((item) => (
          <li key={item.key} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            {item.complete ? (
              <CheckCircle2 aria-label="Done" className="size-5 text-green-600" />
            ) : (
              <Circle aria-label="Not done" className="size-5 text-muted-foreground" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.title}</p>
              <p className="text-sm text-muted-foreground">
                {AREA_LABEL[item.area] ?? item.area} · {item.minutes} min · {item.reason}
              </p>
              <p className="text-xs text-muted-foreground">
                {Math.min(item.done, item.target)} of {item.target} {item.kind === "course" ? "positions" : item.kind === "game_review" ? "game reviewed yourself" : "puzzles"}
              </p>
            </div>
            <Link to={item.link} className={buttonVariants({ variant: item.complete ? "secondary" : "primary", size: "sm" })}>
              {item.complete ? "Do more" : "Start"} →
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">
        Time goes to what costs you the most points per game. Items count today&apos;s puzzles in that area, wherever you solve them.
      </p>
    </section>
  );
}

function Week({ plan }: { plan: Plan }) {
  return (
    <section aria-labelledby="week-title" className="mb-8">
      <h2 id="week-title" className="mb-2 font-semibold">
        This week · plan streak {plan.planStreak} {plan.planStreak === 1 ? "day" : "days"}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {plan.week.map((d) => (
          <li key={d.day} className={cn("rounded-lg border px-3 py-2 text-center text-xs", d.complete && "border-green-600/60")}>
            <p className="font-medium">{DAY_FORMAT.format(new Date(d.day))}</p>
            <p className="text-muted-foreground">{d.completedItems}/{d.items}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GoalForm({ goal, onDone }: { goal: Goal; onDone?: () => void }) {
  const set = useSetGoal();
  const [timeClass, setTimeClass] = useState(goal.goal?.timeClass ?? goal.timeClass);
  const [rating, setRating] = useState(String(goal.goal?.targetRating ?? Math.round(((goal.currentRating ?? 1000) + 200) / 50) * 50));
  const [date, setDate] = useState(goal.goal?.targetDate ?? "");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    set.mutate({ timeClass, targetRating: Number(rating), targetDate: date }, { onSuccess: () => onDone?.() });
  };
  return (
    <form onSubmit={submit} aria-label="Set a goal" className="grid gap-3 sm:grid-cols-3">
      <label className="block text-xs">
        <span className="text-muted-foreground">Time control</span>
        <select value={timeClass} onChange={(e) => setTimeClass(e.target.value)} className={INPUT}>
          {TIME_CLASS_CHOICES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label className="block text-xs">
        <span className="text-muted-foreground">Target rating</span>
        <input type="number" required min={400} max={3200} step={10} value={rating} onChange={(e) => setRating(e.target.value)} className={INPUT} />
      </label>
      <label className="block text-xs">
        <span className="text-muted-foreground">By</span>
        <input type="date" required min={tomorrow()} value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
      </label>
      <div className="sm:col-span-3">
        <button type="submit" disabled={set.isPending} className={buttonVariants({ size: "sm" })}>
          {set.isPending ? "Saving…" : "Save goal"}
        </button>
        {set.isError && <p role="alert" className="mt-1 text-xs text-red-600">{set.error.message}</p>}
      </div>
    </form>
  );
}

function GoalSection({ goal }: { goal: Goal }) {
  const clear = useClearGoal();
  const [editing, setEditing] = useState(false);
  const g = goal.goal;
  return (
    <section aria-labelledby="goal-title" className="mb-8 rounded-lg border p-4">
      <h2 id="goal-title" className="mb-2 font-semibold">Goal</h2>
      {!g || editing ? (
        <>
          {!g && (
            <p className="mb-3 text-sm text-muted-foreground">
              Set a rating and a date. The forecast says honestly whether your recent games are on track, with its uncertainty.
            </p>
          )}
          <GoalForm goal={goal} onDone={() => setEditing(false)} />
        </>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-medium">{g.targetRating} {g.timeClass}</span> by {g.targetDate}
            {goal.currentRating !== null && <> · now {goal.currentRating}</>}
            {g.startRating !== null && <span className="text-muted-foreground"> (started at {g.startRating})</span>}
          </p>
          {goal.forecast && (
            <div className="mt-3 text-sm">
              <p className="font-medium">{FORECAST_LABEL[goal.forecast.status]}</p>
              <p className="text-muted-foreground">
                {forecastText(goal.forecast, g.targetRating, goal.minForecastGames, goal.minForecastSpanDays, goal.forecastWindowDays)}
              </p>
              {goal.forecast.status === "not_enough_games" && (
                <Link to="/games" className="text-primary hover:underline">Sync your games</Link>
              )}
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setEditing(true)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Change goal
            </button>
            <button type="button" onClick={() => clear.mutate()} disabled={clear.isPending}
              className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Clear goal
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Skills({ goal }: { goal: Goal }) {
  const stage = goal.milestones.find((m) => m.current);
  return (
    <section aria-labelledby="skills-title" className="mb-8">
      <h2 id="skills-title" className="mb-1 font-semibold">Skills for the next milestone{stage && `: ${stage.rating}`}</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Typical of players at that rating; a guide, not a rule. Milestones:{" "}
        {goal.milestones.map((m) => `${m.rating}${m.reached ? " ✓" : ""}`).join(" · ")}
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {goal.skills.map((s) => (
          <li key={s.key} className="rounded-lg border p-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-medium">{s.label}</p>
              <p className={cn("text-sm", s.met && "text-green-700 dark:text-green-400")}>{skillValue(s)}</p>
            </div>
            {s.progress !== null && (
              <progress value={s.progress} max={1} aria-label={`${s.label} towards target`}
                className="mt-2 h-2 w-full overflow-hidden rounded [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary" />
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Target {skillTarget(s)}{s.sample ? ` · ${s.sample}` : ""}
            </p>
            <Link to={s.link} className="text-xs text-primary hover:underline">{s.linkText} →</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The signed-in home: today's plan, the goal, and the skills behind it (ADR 0035). */
export default function PlanPage() {
  const plan = usePlan();
  const goal = useGoal();
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Your plan</h1>
      {plan.isPending ? (
        <p className="animate-pulse text-sm text-muted-foreground">Making today&apos;s plan…</p>
      ) : plan.isError ? (
        <div className="mb-8 rounded-lg border p-4 text-sm">
          <p className="font-medium">Could not load today&apos;s plan</p>
          <p className="text-muted-foreground">{plan.error.message}</p>
          <button type="button" onClick={() => plan.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            Try again
          </button>
          <p className="mt-2">
            Or go straight to <Link to="/sessions" className="text-primary hover:underline">today&apos;s session</Link>.
          </p>
        </div>
      ) : (
        <>
          <ClosureBanner closures={plan.data.closures} />
          <TodayPlan plan={plan.data} />
          <Week plan={plan.data} />
        </>
      )}
      {goal.isPending ? null : goal.isError ? (
        <p className="text-sm text-muted-foreground">
          Could not load your goal.{" "}
          <button type="button" onClick={() => goal.refetch()} className="text-primary hover:underline">Try again</button>
        </p>
      ) : (
        <>
          <GoalSection goal={goal.data} />
          <Skills goal={goal.data} />
        </>
      )}
    </div>
  );
}
