import { Link } from "react-router-dom";
import { useConversions, useEndgames } from "@/hooks/useEndgames";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { GOAL_LABEL, playLink } from "@/lib/endgames";
import { cn } from "@/lib/utils";
import type { ConversionPosition, Endgames } from "@/types/endgames";

function Retry({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="rounded-lg border p-4 text-sm">
      <p className="font-medium">Could not load {what}</p>
      <button type="button" onClick={retry} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
        Try again
      </button>
    </div>
  );
}

function DueAgain({ due }: { due: Endgames["due"] }) {
  if (due.length === 0) return null;
  return (
    <section aria-labelledby="endgames-due" className="rounded-lg border border-amber-500/60 p-4">
      <h3 id="endgames-due" className="font-semibold">Due again</h3>
      <p className="mt-1 text-sm text-muted-foreground">Positions you did not hold or convert last time. Play them out again.</p>
      <ul className="mt-3 space-y-2">
        {due.map((d) => (
          <li key={d.key} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="flex-1">{d.title} <span className="text-muted-foreground">· {GOAL_LABEL[d.goal]}</span></span>
            {d.gameId && <Link to={`/games/${d.gameId}`} className="text-xs underline underline-offset-2">The game</Link>}
            <Link to={playLink(d.key)} className={buttonVariants({ size: "sm", variant: "secondary" })}>Play it out →</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FromYourGames() {
  const conversions = useConversions();
  if (conversions.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Looking for positions in your games…</p>;
  if (conversions.isError) return <Retry what="positions from your games" retry={() => conversions.refetch()} />;
  const { positions, windowDays } = conversions.data;
  return (
    <section aria-labelledby="endgames-own">
      <h3 id="endgames-own" className="font-semibold">From your games</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        The move that lost or drew each of your rapid and daily games of the last {windowDays} days, when you could still win
        (Convert it) or hold (Save it). Play on from the position before it.
      </p>
      {positions.length === 0 ? (
        <p className="mt-3 rounded-lg border p-4 text-sm">
          No positions yet: none of your recent analyzed games was lost or drawn from a won or playable position.{" "}
          <Link to="/games" className="underline underline-offset-2">Sync and analyze your games</Link>, or work through the library below.
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {positions.map((p) => <ConversionCard key={p.key} p={p} />)}
        </ul>
      )}
    </section>
  );
}

function ConversionCard({ p }: { p: ConversionPosition }) {
  const convert = p.kind === "convert";
  return (
    <li className="rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium",
          convert ? "bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300" : "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300")}>
          {convert ? "Convert it" : "Save it"}
        </span>
        <span className="truncate text-sm">vs {p.opponent ?? "?"}</span>
        {p.progress?.learned && <span className="ml-auto text-xs text-green-700 dark:text-green-400">✓ done</span>}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        You played {p.playedSan} at {Math.round(p.playerWinPctBefore)}% → {Math.round(p.playerWinPctAfter)}%.
        {p.playedAt && <> {new Date(p.playedAt).toLocaleDateString()}{p.timeClass ? ` · ${p.timeClass}` : ""}</>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to={playLink(p.key)} className={buttonVariants({ size: "sm" })}>Play it out →</Link>
        <Link to={`/games/${p.gameId}?ply=${p.ply}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>See the game</Link>
      </div>
    </li>
  );
}

/** Training › Endgames (ADR 0037): the library, positions from your games, and what is due again. */
export default function EndgamesTab() {
  const endgames = useEndgames();
  if (endgames.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading the endgames…</p>;
  if (endgames.isError) return <Retry what="the endgames" retry={() => endgames.refetch()} />;
  const { lessons, due, learned, total } = endgames.data;
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">
        Play each position out against the engine until the goal is reached: mate, promote, win, or hold the draw. A position
        you fail comes back the same day; one you pass comes back later. {learned} of {total} library positions done.
      </p>
      <DueAgain due={due} />
      <FromYourGames />
      <section aria-labelledby="endgames-library">
        <h3 id="endgames-library" className="font-semibold">The essential endgames</h3>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {lessons.map((l) => (
            <li key={l.id} className="flex flex-col rounded-lg border p-4">
              <h4 className="font-medium">{l.title}</h4>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{l.summary}</p>
              <progress className="mt-3 h-1.5 w-full accent-primary" value={l.learned} max={l.positions.length}
                aria-label={`${l.learned} of ${l.positions.length} positions done`} />
              <p className="mt-1 text-xs text-muted-foreground">{l.learned} of {l.positions.length} positions done</p>
              <Link to={`/training/endgames/${l.id}`} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-3 text-center")}>
                {l.learned === 0 ? "Start" : l.learned === l.positions.length ? "Review" : "Continue"} →
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
