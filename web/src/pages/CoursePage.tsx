import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useCourse, TRAINING_KEY } from "@/hooks/useTraining";
import Breadcrumbs from "@/components/Breadcrumbs";
import LineViewer from "@/components/LineViewer";
import PuzzleBoard from "@/components/PuzzleBoard";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { LEVEL_LABEL } from "@/lib/training";
import { cn } from "@/lib/utils";
import type { Course, CourseStep } from "@/types/training";

function StepList({ course, current, onSelect }: { course: Course; current: string; onSelect: (id: string) => void }) {
  return (
    <nav aria-label="Steps">
      <ol className="space-y-1">
        {course.steps.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s.id)}
              aria-current={s.id === current ? "step" : undefined}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition hover:bg-muted",
                s.id === current && "bg-primary/10 font-medium",
              )}
            >
              <span aria-hidden className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs",
                s.complete && "border-green-600 bg-green-600 text-white",
              )}>
                {s.complete ? "✓" : i + 1}
              </span>
              <span className="flex-1">{s.title}</span>
              <span className="sr-only">{s.complete ? "(complete)" : ""}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Practice({ step, nextStep, onNextStep }: { step: CourseStep; nextStep: CourseStep | null; onNextStep: () => void }) {
  const queryClient = useQueryClient();
  const firstOpen = step.practice.find((p) => !p.solved) ?? step.practice[0];
  const [activeId, setActiveId] = useState(firstOpen?.id);
  const active = step.practice.find((p) => p.id === activeId) ?? firstOpen;
  const solved = step.practice.filter((p) => p.solved).length;
  if (!active) return null;
  const index = step.practice.indexOf(active);
  const nextOpen = step.practice.slice(index + 1).find((p) => !p.solved) ?? step.practice.find((p) => !p.solved && p.id !== active.id);

  return (
    <section aria-labelledby="practice-title" className="mt-8">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 id="practice-title" className="font-semibold">Practice</h3>
        <span className="text-sm text-muted-foreground">{solved} of {step.practice.length} solved</span>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="list" aria-label="Practice positions">
        {step.practice.map((p, i) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setActiveId(p.id)}
            aria-current={p.id === active.id ? "true" : undefined}
            aria-label={`Position ${i + 1}${p.solved ? ", solved" : p.attempted ? ", not solved yet" : ""}`}
            className={cn(
              "h-8 w-8 rounded-md border text-xs font-medium",
              p.solved && "border-green-600 bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400",
              !p.solved && p.attempted && "border-amber-500",
              p.id === active.id && "ring-2 ring-primary",
            )}
          >
            {p.solved ? "✓" : i + 1}
          </button>
        ))}
      </div>
      <p className="mb-3 rounded-md bg-muted/60 px-3 py-2 text-sm">{active.prompt} Play the move of the line.</p>
      <PuzzleBoard
        key={active.puzzle.id}
        puzzle={active.puzzle}
        onResult={() => queryClient.invalidateQueries({ queryKey: TRAINING_KEY })}
        actions={(status) =>
          status === "playing" ? null : nextOpen ? (
            <button type="button" onClick={() => setActiveId(nextOpen.id)} className={buttonVariants({ size: "md" })}>
              Next position →
            </button>
          ) : step.complete || (status === "solved" && solved >= step.practice.length - 1) ? (
            nextStep ? (
              <button type="button" onClick={onNextStep} className={buttonVariants({ size: "md" })}>
                Next step: {nextStep.title} →
              </button>
            ) : (
              <Link to="/training?tab=themes" className={cn(buttonVariants({ size: "md" }), "text-center")}>
                Course complete: practise a theme →
              </Link>
            )
          ) : null
        }
      />
    </section>
  );
}

/** One opening course (ADR 0024): ordered steps, each with its lines and practice positions. */
export default function CoursePage() {
  const { courseId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const course = useCourse(courseId);

  if (course.isPending) return <div className="p-8 text-sm text-muted-foreground animate-pulse">Loading the course…</div>;
  if (course.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="rounded-lg border p-6 text-center text-sm">
          <p className="font-medium">Could not load this course</p>
          <p className="mt-1 text-muted-foreground">{course.error.message}</p>
          <Link to="/training" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-4")}>Back to Training</Link>
        </div>
      </div>
    );
  }

  const c = course.data;
  const stepId = c.steps.some((s) => s.id === params.get("step")) ? params.get("step")! : (c.currentStepId ?? c.steps[0].id);
  const index = c.steps.findIndex((s) => s.id === stepId);
  const step = c.steps[index];
  const nextStep = c.steps[index + 1] ?? null;
  const select = (id: string) => setParams({ step: id });
  const done = c.steps.filter((s) => s.complete).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <Breadcrumbs items={[
        { label: "Training", to: "/training" },
        { label: "Openings", to: "/training" },
        { label: c.title, to: `/training/courses/${c.id}` },
        { label: `Step ${index + 1}` },
      ]} />
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{c.title}</h1>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{LEVEL_LABEL[c.level]}</span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{c.summary}</p>
        <p className="mt-1 text-xs text-muted-foreground">{done} of {c.steps.length} steps complete</p>
        <p className="mt-1 text-xs">
          <Link to="/repertoire?tab=tree" className="underline underline-offset-2">Keep this course's lines in your repertoire and drill them →</Link>
        </p>
      </div>

      <div className="flex flex-col gap-8 md:flex-row">
        <aside className="md:w-56 md:shrink-0">
          <StepList course={c} current={step.id} onSelect={select} />
        </aside>

        <article className="min-w-0 flex-1" aria-labelledby="step-title">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Step {index + 1} of {c.steps.length}</p>
          <h2 id="step-title" className="mt-1 text-xl font-semibold">{step.title}</h2>
          {step.complete && (
            <p className="mt-2 inline-block rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-950 dark:text-green-300">
              Step complete
            </p>
          )}
          <div className="mt-4 space-y-3 text-sm leading-relaxed">
            {step.paragraphs.map((p) => <p key={p}>{p}</p>)}
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {step.lines.map((line) => <LineViewer key={line.id} line={line} />)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            A move marked ? is a mistake and ?! an inaccuracy, as the engine judged them.
          </p>

          <Practice key={step.id} step={step} nextStep={nextStep} onNextStep={() => nextStep && select(nextStep.id)} />

          <p className="mt-8 border-t pt-3 text-xs text-muted-foreground">{c.linesSource} Text: {c.license}.</p>
        </article>
      </div>
    </div>
  );
}
