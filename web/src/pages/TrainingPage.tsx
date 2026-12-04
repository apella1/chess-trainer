import { Link, useSearchParams } from "react-router-dom";
import { useCourses, useMasterGames, useThemes } from "@/hooks/useTraining";
import TrainingTodayCard from "@/components/TrainingTodayCard";
import EndgamesTab from "@/components/EndgamesTab";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { LEVEL_LABEL, MASTERY_LABEL, TRAINING_TABS, type TrainingTab } from "@/lib/training";
import { cn } from "@/lib/utils";

function ErrorBox({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="rounded-lg border p-4 text-sm">
      <p className="font-medium">Could not load {what}</p>
      <button type="button" onClick={retry} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
        Try again
      </button>
    </div>
  );
}

function Openings() {
  const courses = useCourses();
  if (courses.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading courses…</p>;
  if (courses.isError) return <ErrorBox what="the courses" retry={() => courses.refetch()} />;
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {courses.data.map((c) => {
        const started = c.completedSteps > 0 || c.lastPractisedAt != null;
        const done = c.nextStepId == null;
        return (
          <li key={c.id} className="flex flex-col rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{c.title}</h3>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{LEVEL_LABEL[c.level]}</span>
            </div>
            <p className="mt-1 flex-1 text-sm text-muted-foreground">{c.summary}</p>
            <progress className="mt-3 h-1.5 w-full accent-primary" value={c.completedSteps} max={c.stepCount}
              aria-label={`${c.completedSteps} of ${c.stepCount} steps complete`} />
            <p className="mt-1 text-xs text-muted-foreground">
              {done ? "Course complete" : `${c.completedSteps} of ${c.stepCount} steps complete · next: ${c.nextStepTitle}`}
            </p>
            <Link to={`/training/courses/${c.id}${c.nextStepId ? `?step=${c.nextStepId}` : ""}`}
              className={cn(buttonVariants({ size: "md", variant: "secondary" }), "mt-3 text-center")}>
              {done ? "Review the course" : started ? "Continue →" : "Start the course →"}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Themes() {
  const catalogue = useThemes();
  if (catalogue.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading themes…</p>;
  if (catalogue.isError) return <ErrorBox what="the themes" retry={() => catalogue.refetch()} />;
  const { levels, themes } = catalogue.data;
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Each theme is one idea with short puzzles at its level. They are supplementary puzzles from the Lichess puzzle
        database (CC0), kept apart from your own puzzles: they never change your weaknesses or your review schedule.
        A theme is mastered when you solve 8 of your last 10.
      </p>
      {levels.map((level) => (
        <section key={level.id} aria-labelledby={`level-${level.id}`}>
          <h3 id={`level-${level.id}`} className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{level.title}</h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {themes.filter((t) => t.level === level.id).map((t) => {
              const mastery = MASTERY_LABEL[t.mastery];
              return (
                <li key={t.id} className={cn("rounded-lg border p-4", t.learnNext && "border-primary ring-1 ring-primary")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-medium">{t.title}</h4>
                    {t.learnNext && <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">Learn next</span>}
                    <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs", mastery.className)}>{mastery.label}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t.attempts === 0 ? `${t.puzzleCount} puzzles` : `${t.solvedRecent} of your last ${t.recentAttempts} solved`}
                    {t.ownMistakes > 0 && <> · {t.ownMistakes} in your games</>}
                  </p>
                  <Link to={`/training/themes/${t.id}`}
                    className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-3 inline-flex")}>
                    {t.attempts === 0 ? "Start" : "Practise"} →
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function MasterGames() {
  const games = useMasterGames();
  if (games.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading master games…</p>;
  if (games.isError) return <ErrorBox what="the master games" retry={() => games.refetch()} />;
  if (games.data.length === 0) {
    return <p className="text-sm text-muted-foreground">The master games are imported when the API starts. Restart it, then come back.</p>;
  }
  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        Famous games, analyzed by the engine like yours. Step through them, compare each move with the engine, and ask the
        coach why a move works. Game scores from 1851–1907 are public domain.
      </p>
      <ul className="space-y-3">
        {games.data.map((g) => (
          <li key={g.gameId} className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{g.white} – {g.black} <span className="text-muted-foreground">{g.result}</span></p>
              <p className="text-xs text-muted-foreground">{[g.event, g.year].filter(Boolean).join(", ")}</p>
              {g.theme && <p className="mt-1 text-sm">{g.theme}</p>}
            </div>
            {g.level && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{LEVEL_LABEL[g.level]}</span>}
            {g.analysisStatus === "done" ? (
              <Link to={`/games/${g.gameId}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>Replay with the coach →</Link>
            ) : (
              <Link to={`/games/${g.gameId}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>
                Replay (analysis {g.analysisStatus === "failed" ? "failed" : "queued"}) →
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The training ground (Phase 10c, ADR 0024): openings, themes, endgames (ADR 0037), and master games. */
export default function TrainingPage() {
  const [params, setParams] = useSearchParams();
  const tab: TrainingTab = TRAINING_TABS.some((t) => t.id === params.get("tab")) ? (params.get("tab") as TrainingTab) : "openings";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Training</h1>
        <p className="mt-1 text-sm text-muted-foreground">Study beyond your own games: opening courses, themes by level, endgames, and master games</p>
      </div>

      <TrainingTodayCard className="mb-6" />

      <div role="tablist" aria-label="Training sections" className="mb-4 flex gap-1 border-b">
        {TRAINING_TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setParams(t.id === "openings" ? {} : { tab: t.id }, { replace: true })}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition",
              tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "openings" && <Openings />}
        {tab === "themes" && <Themes />}
        {tab === "endgames" && <EndgamesTab />}
        {tab === "master" && <MasterGames />}
      </div>
    </div>
  );
}
