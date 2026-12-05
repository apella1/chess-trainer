import { useId, useState } from "react";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { parseTypedMove } from "@/lib/boardText";
import { cn } from "@/lib/utils";

/**
 * "Type your move" (ADR 0042 §3): plays a move by typing SAN (Nf3) or UCI (g1f3), for keyboard
 * and screen-reader users. The parent's handler judges the move, as for a click or a drag.
 */
export default function MoveInput({ fen, onMove, disabled = false }: {
  fen: string;
  onMove: (uci: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseTypedMove(fen, text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    setText("");
    onMove(parsed.uci);
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor={id} className="font-medium">Type your move</label>
      <input id={id} value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} autoComplete="off" spellCheck={false}
        aria-describedby={error ? `${id}-error` : `${id}-hint`} aria-invalid={error ? true : undefined}
        className="w-28 rounded-md border bg-background px-2 py-1 font-mono" />
      <button type="submit" disabled={disabled} className={cn(buttonVariants({ size: "sm", variant: "secondary" }))}>Play</button>
      {error ? (
        <p id={`${id}-error`} role="alert" className="w-full text-red-700 dark:text-red-400">{error}</p>
      ) : (
        <p id={`${id}-hint`} className="w-full text-xs text-muted-foreground">For example e4, Nf3, exd5, O-O or g1f3.</p>
      )}
    </form>
  );
}
