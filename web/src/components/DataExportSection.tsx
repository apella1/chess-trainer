import { EXPORT_URL } from "@/api/export";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

/** Settings → Your data: download everything the app holds about your training (ADR 0027). */
export default function DataExportSection() {
  return (
    <div className="text-sm">
      <p className="text-muted-foreground">
        A zip with your own games as PGN (opens in any chess program), their engine analysis, and your puzzle attempts,
        review schedule, sessions, AI reviews, coach conversations, and players as JSON. Your password is never included.
      </p>
      <a href={EXPORT_URL} download className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3")}>
        Download your data
      </a>
      <p className="mt-2 text-xs text-muted-foreground">
        The database is also backed up daily into <code>backups/scheduled/</code> on this computer.
      </p>
    </div>
  );
}
