import { Link, useParams } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import Breadcrumbs from "@/components/Breadcrumbs";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useEndgames } from "@/hooks/useEndgames";
import { useTheme } from "@/hooks/useTheme";
import { getBoardTheme } from "@/lib/theme";
import { symbolPieces } from "@/components/chess-pieces";
import { GOAL_LABEL, playLink } from "@/lib/endgames";
import { cn } from "@/lib/utils";
import { playFromEndgame } from "@/lib/play";

/** One endgame lesson (ADR 0037): the idea, then each position to play out against the engine. */
export default function EndgameLessonPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const endgames = useEndgames();
  const { settings } = useTheme();
  const boardTheme = getBoardTheme(settings.boardThemeId);
  const pieces = settings.pieceStyleId === "symbol" ? symbolPieces : undefined;

  if (endgames.isPending) return <p className="mx-auto max-w-4xl animate-pulse px-4 py-8 text-sm text-muted-foreground">Loading the lesson…</p>;
  if (endgames.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 text-sm">
        <p className="font-medium">Could not load the lesson</p>
        <button type="button" onClick={() => endgames.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>Try again</button>
      </div>
    );
  }
  const lessons = endgames.data.lessons;
  const index = lessons.findIndex((l) => l.id === lessonId);
  const lesson = lessons[index];
  if (!lesson) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 text-sm">
        <p className="font-medium">There is no such endgame lesson.</p>
        <Link to="/training?tab=endgames" className="mt-2 inline-block underline underline-offset-2">Back to the endgames</Link>
      </div>
    );
  }
  const next = lessons[index + 1];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Breadcrumbs items={[
        { label: "Training", to: "/training" },
        { label: "Endgames", to: "/training?tab=endgames" },
        { label: lesson.title },
      ]} />
      <h1 className="text-2xl font-bold">{lesson.title}</h1>
      <div className="mt-4 space-y-3 text-sm leading-relaxed">
        {lesson.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      </div>

      <ul className="mt-8 space-y-6">
        {lesson.positions.map((p) => (
          <li key={p.key} className="flex flex-col gap-4 rounded-lg border p-4 sm:flex-row">
            <div className="w-full max-w-[220px] shrink-0" aria-hidden>
              <Chessboard options={{
                position: p.fen,
                boardOrientation: p.fen.split(" ")[1] === "b" ? "black" : "white",
                allowDragging: false,
                showNotation: false,
                darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
                lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
                ...(pieces ? { pieces } : {}),
              }} />
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">{p.title}</h2>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{GOAL_LABEL[p.goal]} · {p.moveLimit} moves</span>
                {p.progress?.learned && <span className="text-xs text-green-700 dark:text-green-400">✓ done</span>}
                {p.progress?.due && p.progress.lastResult === "failed" && <span className="text-xs text-amber-600">due again</span>}
              </div>
              <p className="mt-2 text-sm">{p.prompt}</p>
              {p.progress && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {p.progress.successes} of {p.progress.attempts} play-outs succeeded
                  {!p.progress.due && <> · next {new Date(p.progress.dueAt).toLocaleDateString()}</>}
                </p>
              )}
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-muted-foreground">Hint: the key move</summary>
                <p className="mt-1 font-mono">{p.keyMoveSan}</p>
              </details>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Link to={playLink(p.key)} className={cn(buttonVariants({ size: "sm" }), "inline-flex")}>
                  {p.progress ? "Play it again" : "Play it out"} →
                </Link>
                <Link to={playFromEndgame(p.key)} className="text-xs underline underline-offset-2">Play a timed game from here</Link>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap gap-2">
        {next ? (
          <Link to={`/training/endgames/${next.id}`} className={buttonVariants({ variant: "secondary" })}>Next lesson: {next.title} →</Link>
        ) : (
          <Link to="/training?tab=endgames" className={buttonVariants({ variant: "secondary" })}>Back to the endgames →</Link>
        )}
      </div>
    </div>
  );
}
