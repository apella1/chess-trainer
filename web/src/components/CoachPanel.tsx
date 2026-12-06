import { useState, type FormEvent } from "react";
import { useAskCoach, useCoachThread } from "@/hooks/useCoach";
import { Button } from "@/components/ui/Button";
import { COACH } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { formatCoachEstimate } from "@/lib/coach";
import type { CoachContext, CoachMessage } from "@/types/coach";

/** Matches CoachService.MAX_QUESTION_CHARS. */
const MAX_QUESTION_CHARS = 500;

interface Props {
  context: CoachContext;
  /** What the conversation is about, shown under the title (for example "Move 12. Bxe2"). */
  subject: string;
  /** Ready-made questions offered as one-click chips. */
  suggestions?: string[];
  className?: string;
}

function QuestionStatus({ message, onAskAgain }: { message: CoachMessage; onAskAgain: () => void }) {
  if (message.status === "QUEUED" || message.status === "WRITING") {
    return (
      <p role="status" className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-blue-500" />
        {message.status === "QUEUED" ? "Waiting for the coach" : "The coach is thinking"}
        {message.estimateSeconds != null && `: ${formatCoachEstimate(message.estimateSeconds)}`}
      </p>
    );
  }
  if (message.status === "FAILED") {
    return (
      <p className="mt-2 text-xs text-red-700 dark:text-red-400">
        The coach could not answer this one.{" "}
        <button type="button" onClick={onAskAgain} className="font-medium underline">
          Ask again
        </button>
      </p>
    );
  }
  return null;
}

function Bubble({ message, onAskAgain }: { message: CoachMessage; onAskAgain: (q: string) => void }) {
  if (message.role === "user") {
    return (
      <li className="ml-8 self-end">
        <p className="whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">{message.body}</p>
        <QuestionStatus message={message} onAskAgain={() => onAskAgain(message.body)} />
      </li>
    );
  }
  const flagged = message.validationStatus === "flagged";
  return (
    <li className="mr-8">
      <p className={cn(
        "whitespace-pre-wrap rounded-lg border px-3 py-2 text-sm",
        flagged ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40" : "bg-muted/50",
      )}>
        {message.body}
      </p>
      {flagged && (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
          This answer did not pass the fact check: a move, a number or where it puts a piece may not match the board and the engine.
        </p>
      )}
    </li>
  );
}

/**
 * Ask the AI coach about a move or a puzzle (ADR 0022). The same panel is used in the game view,
 * on Train, and in sessions. Answers come from the local model, grounded in the engine's facts;
 * the panel polls while one is being written.
 */
export default function CoachPanel({ context, subject, suggestions = [], className }: Props) {
  const thread = useCoachThread(context);
  const ask = useAskCoach(context);
  const [draft, setDraft] = useState("");

  const pending = thread.data?.pending ?? false;
  const busy = pending || ask.isPending;
  const messages = thread.data?.messages ?? [];

  const send = (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    ask.mutate(text, { onSuccess: () => setDraft("") });
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  return (
    <section aria-label={COACH.TITLE} className={cn("rounded-lg border p-4", className)}>
      <h3 className="font-semibold">{COACH.TITLE}</h3>
      <p className="text-xs text-muted-foreground">{subject}</p>

      {thread.isLoading && <p className="mt-3 text-sm text-muted-foreground">Loading…</p>}
      {thread.isError && (
        <p className="mt-3 text-sm text-red-700 dark:text-red-400">Could not load the conversation. {thread.error.message}</p>
      )}

      {!thread.isLoading && messages.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">{COACH.EMPTY}</p>
      )}

      {messages.length > 0 && (
        <ol className="mt-3 flex max-h-96 flex-col gap-3 overflow-y-auto" aria-live="polite">
          {messages.map((m) => <Bubble key={m.id} message={m} onAskAgain={send} />)}
        </ol>
      )}

      {suggestions.length > 0 && !busy && (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              className="rounded-full border px-3 py-1 text-xs hover:bg-muted"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-2">
        <label htmlFor={`coach-${subject}`} className="sr-only">Your question</label>
        <textarea
          id={`coach-${subject}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(draft);
            }
          }}
          maxLength={MAX_QUESTION_CHARS}
          rows={2}
          placeholder={COACH.PLACEHOLDER}
          className="w-full resize-none rounded-md border bg-background px-3 py-2 text-sm"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{COACH.GROUNDING}</span>
          <Button type="submit" size="sm" disabled={busy || !draft.trim()}>
            {ask.isPending ? "Asking…" : "Ask"}
          </Button>
        </div>
        {ask.isError && <p className="text-xs text-red-700 dark:text-red-400">{ask.error.message}</p>}
      </form>
    </section>
  );
}
