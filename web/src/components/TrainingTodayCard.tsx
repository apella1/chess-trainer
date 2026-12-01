import { Link } from "react-router-dom";
import { useTrainingToday } from "@/hooks/useTraining";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { LEVEL_LABEL } from "@/lib/training";
import { cn } from "@/lib/utils";

/** Today's suggestion from the training ground (ADR 0024): continue a course, or the learn-next theme. */
export default function TrainingTodayCard({ className }: { className?: string }) {
  const today = useTrainingToday();
  if (today.isPending) return null;
  if (today.isError) {
    return (
      <div className={cn("rounded-lg border p-4 text-sm", className)}>
        <p className="font-medium">Could not load today&apos;s training</p>
        <button type="button" onClick={() => today.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
          Try again
        </button>
      </div>
    );
  }
  const t = today.data;
  return (
    <div className={cn("rounded-lg border p-4", className)}>
      <h2 className="font-semibold">Today in Training</h2>
      {t.kind === "course" && t.courseId && t.stepId ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <p>
            Continue <span className="font-medium">{t.courseTitle}</span>: step {t.stepNumber} of {t.stepCount},{" "}
            {t.stepTitle}.
          </p>
          <Link to={`/training/courses/${t.courseId}?step=${t.stepId}`} className={cn(buttonVariants({ size: "md" }), "ml-auto")}>
            Continue where you left off →
          </Link>
        </div>
      ) : t.kind === "theme" && t.themeId ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <p>
            Learn next: <span className="font-medium">{t.themeTitle}</span>
            {t.themeLevel && <span className="text-muted-foreground"> ({LEVEL_LABEL[t.themeLevel]})</span>}. Short
            supplementary puzzles on one idea.
          </p>
          <Link to={`/training/themes/${t.themeId}`} className={cn(buttonVariants({ size: "md" }), "ml-auto")}>
            Practise {t.themeTitle} →
          </Link>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Every theme is mastered. Replay a <Link to="/training?tab=master" className="text-primary hover:underline">master game</Link> with the coach.
        </p>
      )}
    </div>
  );
}
