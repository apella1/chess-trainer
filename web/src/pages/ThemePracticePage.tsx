import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { TRAINING_KEY, useThemePractice, useThemes } from "@/hooks/useTraining";
import Breadcrumbs from "@/components/Breadcrumbs";
import PuzzleBoard from "@/components/PuzzleBoard";
import TacticsRatingBadge from "@/components/TacticsRatingBadge";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { LEVEL_LABEL, MASTERY_LABEL } from "@/lib/training";
import { cn } from "@/lib/utils";

/** Supplementary puzzles of one theme (ADR 0024), labelled with their source and license. */
export default function ThemePracticePage() {
  const { themeId = "" } = useParams();
  const queryClient = useQueryClient();
  const practice = useThemePractice(themeId);
  const catalogue = useThemes();
  const [index, setIndex] = useState(0);

  if (practice.isPending) return <div className="p-8 text-sm text-muted-foreground animate-pulse">Loading puzzles…</div>;
  if (practice.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="rounded-lg border p-6 text-center text-sm">
          <p className="font-medium">Could not load this theme</p>
          <p className="mt-1 text-muted-foreground">{practice.error.message}</p>
          <Link to="/training?tab=themes" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-4")}>Back to the themes</Link>
        </div>
      </div>
    );
  }

  const { theme, puzzles, solved, total } = practice.data;
  const puzzle = puzzles[index];
  const mastery = MASTERY_LABEL[theme.mastery];
  const learnNext = catalogue.data?.themes.find((t) => t.learnNext && t.id !== theme.id);
  const nextBatch = () => {
    setIndex(0);
    queryClient.invalidateQueries({ queryKey: TRAINING_KEY });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <Breadcrumbs items={[
        { label: "Training", to: "/training" },
        { label: "Themes", to: "/training?tab=themes" },
        { label: theme.title },
      ]} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">{theme.title}</h1>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{LEVEL_LABEL[theme.level]}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs", mastery.className)}>{mastery.label}</span>
        <span className="ml-auto"><TacticsRatingBadge /></span>
      </div>
      <p className="text-sm text-muted-foreground">{theme.description}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {solved} of {total} solved
        {theme.recentAttempts > 0 && <> · {theme.solvedRecent} of your last {theme.recentAttempts}</>} · mastered at 8 of the last 10
      </p>

      {theme.ownMistakes > 0 && theme.mistakeTypes[0] && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <span>You made <span className="font-semibold">{theme.ownMistakes}</span> mistakes of this kind in your games.</span>
          <Link to={`/train?theme=${theme.mistakeTypes[0]}`} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "ml-auto")}>
            Train your own →
          </Link>
        </div>
      )}

      <div className="mt-6">
        {puzzle ? (
          <PuzzleBoard
            key={puzzle.id}
            puzzle={puzzle}
            onResult={() => queryClient.invalidateQueries({ queryKey: [...TRAINING_KEY, "themes"] })}
            actions={(status) =>
              status === "playing" ? null : index + 1 < puzzles.length ? (
                <button type="button" onClick={() => setIndex(index + 1)} className={buttonVariants({ size: "md" })}>
                  Next puzzle →
                </button>
              ) : (
                <button type="button" onClick={nextBatch} className={buttonVariants({ size: "md" })}>
                  More puzzles →
                </button>
              )
            }
            footer={
              <>
                Supplementary puzzle {index + 1} of {puzzles.length}
                {puzzle.rating ? `, Lichess rating ${puzzle.rating}` : ""}. From the Lichess puzzle database ({puzzle.license ?? "CC0-1.0"});
                not counted in your weaknesses.{" "}
                {puzzle.sourceUrl && (
                  <a href={puzzle.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Source</a>
                )}
              </>
            }
          />
        ) : (
          <div className="rounded-lg border p-6 text-center text-sm">
            <p className="font-medium">You have solved every puzzle in {theme.title}.</p>
            <p className="mt-1 text-muted-foreground">Keep the idea fresh in your own games, or move on to the next theme.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              {learnNext ? (
                <Link to={`/training/themes/${learnNext.id}`} className={buttonVariants({ size: "md" })}>
                  Learn next: {learnNext.title} →
                </Link>
              ) : (
                <Link to="/training?tab=master" className={buttonVariants({ size: "md" })}>Replay a master game →</Link>
              )}
              <Link to="/training?tab=themes" className={buttonVariants({ variant: "secondary", size: "md" })}>All themes</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
