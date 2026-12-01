import { ANALYSIS_GUIDE } from "@/lib/brand";
import { Button } from "@/components/ui/Button";

/**
 * The game view's short "how to read the analysis" guide (Phase 10b). Shown on the first visit,
 * dismissed for good with "Got it"; the ? button in the game header brings it back.
 */
export default function AnalysisGuide({ onDismiss }: { onDismiss: () => void }) {
  return (
    <section aria-label={ANALYSIS_GUIDE.TITLE} className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/40">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-semibold">{ANALYSIS_GUIDE.TITLE}</h2>
        <Button variant="secondary" size="sm" onClick={onDismiss}>Got it</Button>
      </div>
      <ol className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {ANALYSIS_GUIDE.STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-2">
            <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              {i + 1}
            </span>
            <span>
              <span className="font-medium">{step.title}. </span>
              <span className="text-muted-foreground">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
