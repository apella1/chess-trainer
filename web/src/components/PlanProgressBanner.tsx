import { Link } from "react-router-dom";
import { usePlan } from "@/hooks/usePlan";
import { cn } from "@/lib/utils";

/** Today's plan progress on the Sessions page, linking back to the plan (ADR 0035 §8, rule 12). */
export default function PlanProgressBanner({ className }: { className?: string }) {
  const plan = usePlan();
  if (plan.isPending || plan.isError || plan.data.items.length === 0) return null;
  const p = plan.data;
  const next = p.items.find((i) => !i.complete);
  return (
    <div role="status" className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm", className)}>
      <p>
        <span className="font-medium">Today&apos;s plan: {p.completedItems} of {p.items.length} done</span>
        {next ? <span className="text-muted-foreground"> · next: {next.title}</span> : <span className="text-muted-foreground"> · all done</span>}
      </p>
      <Link to="/plan" className="text-primary hover:underline">Open your plan →</Link>
    </div>
  );
}
