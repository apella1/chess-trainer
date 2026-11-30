import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { recordSession } from "@/api/sessions";
import PuzzleBoard from "@/components/PuzzleBoard";
import type { PuzzleDto } from "@/types/puzzles";
import type { RecordSessionRequest } from "@/types/sessions";

interface SessionRunnerProps {
  /** The player whose puzzles these are (yours or one you follow); attempts are always yours. */
  username: string;
  /** The queue snapshot taken when the session started, due reviews first. */
  puzzles: PuzzleDto[];
  /** Mistake types the session was limited to (empty for a normal session). */
  focusTypes: string[];
  /** Leave the session and return to the Sessions overview. */
  onClose: () => void;
  /** Start another session from a fresh queue. */
  onNextSession: () => void;
  /** Timed drill: per-puzzle limit in ms (a timeout is a failure). */
  timeLimitMs?: number;
  /** What the session drew from, for the header and summary (e.g. "Drill: time pressure"). */
  label?: string;
}

/** Result per queue position: solved, failed, or not attempted yet. */
type Result = boolean | undefined;

function formatType(type: string) {
  return type.replace(/_/g, " ");
}

/**
 * Runs a practice session: one puzzle at a time on the Train board, with progress, then a summary.
 * The session is recorded exactly once, when it is finished or left (End session, or navigating
 * away), and only if at least one puzzle was attempted. Only the first result of each puzzle
 * counts, and there is no retry, so a failed puzzle stays in Leitner box 1.
 */
export default function SessionRunner({
  username, puzzles, focusTypes, onClose, onNextSession, timeLimitMs, label,
}: SessionRunnerProps) {
  const queryClient = useQueryClient();
  const startedAt = useRef(Date.now());
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const resultsRef = useRef<Result[]>([]);
  const [finished, setFinished] = useState(false);
  const recordedRequest = useRef<RecordSessionRequest | null>(null);

  const recordMutation = useMutation({
    mutationFn: (request: RecordSessionRequest) => recordSession(request),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recent-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["today-queue", username] });
    },
  });
  const { mutate } = recordMutation;

  /** Record the session once. Returns false when nothing was attempted (nothing to record). */
  const record = useCallback((): boolean => {
    if (recordedRequest.current) return true;
    const attempted = resultsRef.current.filter((r): r is boolean => r !== undefined);
    if (attempted.length === 0) return false;
    const request: RecordSessionRequest = {
      puzzlesTotal: attempted.length,
      puzzlesSolved: attempted.filter(Boolean).length,
      focusTypes,
      durationMs: Date.now() - startedAt.current,
    };
    recordedRequest.current = request;
    mutate(request);
    return true;
  }, [focusTypes, mutate]);

  // Leaving the page mid-session still records what was attempted.
  const recordRef = useRef(record);
  useEffect(() => {
    recordRef.current = record;
  }, [record]);
  useEffect(() => () => {
    recordRef.current();
  }, []);

  const handleResult = useCallback((solved: boolean) => {
    if (resultsRef.current[index] !== undefined) return; // first result only
    const next = [...resultsRef.current];
    next[index] = solved;
    resultsRef.current = next;
    setResults(next);
  }, [index]);

  const finish = () => {
    if (record()) {
      setFinished(true);
    } else {
      onClose();
    }
  };

  const attempted = results.filter((r): r is boolean => r !== undefined);
  const solvedCount = attempted.filter(Boolean).length;

  if (finished) {
    const rate = attempted.length > 0 ? Math.round((solvedCount * 100) / attempted.length) : 0;
    const minutes = Math.max(1, Math.round((recordedRequest.current?.durationMs ?? 0) / 60000));
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-2xl font-bold">Session complete</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {label ?? (focusTypes.length > 0 ? `Focus: ${focusTypes.map(formatType).join(", ")}` : "Daily practice")}
        </p>

        <div className="mt-6 flex gap-8 rounded-lg border p-4 text-sm">
          <div>
            <span className="text-2xl font-bold">{solvedCount} of {attempted.length}</span>
            <p className="text-muted-foreground">Solved</p>
          </div>
          <div>
            <span className="text-2xl font-bold">{rate}%</span>
            <p className="text-muted-foreground">Success rate</p>
          </div>
          <div>
            <span className="text-2xl font-bold">{minutes}m</span>
            <p className="text-muted-foreground">Time</p>
          </div>
        </div>

        <ul className="mt-4 space-y-1 text-sm">
          {puzzles.map((p, i) => results[i] !== undefined && (
            <li key={p.id} className="flex items-center gap-2">
              <span className={results[i] ? "text-green-600" : "text-red-600"}>{results[i] ? "✓" : "✗"}</span>
              <span className="capitalize">{formatType(p.themes.find((t) => t !== "other") ?? "puzzle")}</span>
              {!results[i] && <span className="text-xs text-muted-foreground">back to box 1, due again today</span>}
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs text-muted-foreground" role="status">
          {recordMutation.isPending && "Saving session…"}
          {recordMutation.isSuccess && "Saved to your session history."}
        </p>
        {recordMutation.isError && (
          <p className="mt-2 text-sm text-red-600">
            Could not save this session.{" "}
            <button
              onClick={() => recordedRequest.current && mutate(recordedRequest.current)}
              className="font-medium underline underline-offset-2"
            >
              Retry
            </button>
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={onNextSession}
            className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90">
            Start next session →
          </button>
          <Link to="/weaknesses" className="rounded-lg border px-4 py-2 text-sm font-medium transition hover:bg-muted">
            See your weaknesses
          </Link>
          <button onClick={onClose} className="rounded-lg border px-4 py-2 text-sm font-medium transition hover:bg-muted">
            Back to Sessions
          </button>
        </div>
      </div>
    );
  }

  const puzzle = puzzles[index];
  const isLast = index === puzzles.length - 1;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{timeLimitMs ? "Timed drill" : "Practice session"}</h1>
          <p className="text-sm text-muted-foreground">
            Puzzle {index + 1} of {puzzles.length}
            {label
              ? <span> · {label}</span>
              : focusTypes.length > 0 && <span className="capitalize"> · focus: {focusTypes.map(formatType).join(", ")}</span>}
            {timeLimitMs && <span> · {timeLimitMs / 1000}s per puzzle</span>}
          </p>
        </div>
        <button onClick={finish} className="rounded-lg border px-3 py-1.5 text-sm font-medium transition hover:bg-muted">
          End session
        </button>
      </div>

      <ol className="mb-6 flex gap-1" aria-label={`Progress: ${attempted.length} of ${puzzles.length} attempted`}>
        {puzzles.map((p, i) => (
          <li key={p.id} className={`h-1.5 flex-1 rounded-full ${
            results[i] === true ? "bg-green-500"
              : results[i] === false ? "bg-red-500"
                : i === index ? "bg-primary" : "bg-muted"
          }`} />
        ))}
      </ol>

      <PuzzleBoard
        key={puzzle.id}
        puzzle={puzzle}
        allowRetry={false}
        onResult={handleResult}
        timeLimitMs={timeLimitMs}
        footer="From your own games"
        actions={(status) => status !== "playing" && (
          <button
            onClick={isLast ? finish : () => setIndex((i) => i + 1)}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            {isLast ? "Finish session" : "Next puzzle →"}
          </button>
        )}
      />
    </div>
  );
}
