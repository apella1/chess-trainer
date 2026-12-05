import { Link, useSearchParams } from "react-router-dom";
import PageShell from "@/components/PageShell";
import PracticeGameView from "@/components/play/PracticeGameView";
import PracticeSetup, { type LinkedStart } from "@/components/play/PracticeSetup";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { usePracticeOverview } from "@/hooks/usePlay";
import { END_REASON, RESULT_LABEL, START_LABEL } from "@/lib/play";
import { cn } from "@/lib/utils";
import type { PracticeOverview } from "@/types/play";

/** A start handed over by a link: `?kind=repertoire&move=`, `?kind=endgame&key=`, `?kind=game&game=&ply=`. */
function linkedStart(params: URLSearchParams): LinkedStart | null {
  const kind = params.get("kind");
  if (kind === "repertoire" && params.get("move")) {
    return { kind, label: "From the repertoire line you chose, as its colour.", fields: { repertoireMoveId: params.get("move")! } };
  }
  if (kind === "endgame" && params.get("key")) {
    return { kind, label: "From the endgame position you chose, as the side to move.", fields: { endgameKey: params.get("key")! } };
  }
  const ply = Number(params.get("ply"));
  if (kind === "game" && params.get("game") && Number.isInteger(ply) && ply >= 1) {
    return { kind, label: `From your game, before move ${Math.ceil(ply / 2)}, with your colour.`, fields: { gameId: params.get("game")!, ply } };
  }
  return null;
}

function Recent({ overview }: { overview: PracticeOverview }) {
  if (overview.recent.length === 0) {
    return <p className="text-sm text-muted-foreground">No practice games yet. Your finished games appear here, analyzed and ready to review.</p>;
  }
  return (
    <ul className="space-y-2">
      {overview.recent.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
          <span className="font-medium">{r.result ? RESULT_LABEL[r.result] : "—"}</span>
          <span className="text-muted-foreground">
            {r.endReason ? END_REASON[r.endReason] ?? r.endReason : ""} · {r.opponent ?? `level ${r.level}`} · {r.timeControl} · {START_LABEL[r.startKind]}
            {r.score.asked > 0 && ` · threats ${r.score.correct}/${r.score.asked}`}
            {r.finishedAt && ` · ${new Date(r.finishedAt).toLocaleDateString()}`}
          </span>
          {r.gameId && (
            <span className="ml-auto flex gap-2">
              <Link to={`/games/${r.gameId}?self=1`} className="underline underline-offset-2">Review it yourself</Link>
              <Link to={`/games/${r.gameId}`} className="underline underline-offset-2">Analysis</Link>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function ClockSummary({ overview }: { overview: PracticeOverview }) {
  const c = overview.clock;
  if (!c) return null;
  const secs = (v: number | null) => (v == null ? "—" : `${v}s`);
  return (
    <section aria-labelledby="practice-clock" className="rounded-lg border p-4 text-sm">
      <h2 id="practice-clock" className="font-semibold">Your clock in practice games</h2>
      <p className="mt-1 text-muted-foreground">
        Median time per move: opening {secs(c.medianSecondsPerMove.opening)}, middlegame {secs(c.medianSecondsPerMove.middlegame)},
        endgame {secs(c.medianSecondsPerMove.endgame)} · {c.timeTroubleMovesPct ?? 0}% of moves in time trouble · {c.lossesOnTime} lost on
        time ({c.games} analyzed {c.games === 1 ? "game" : "games"}). Kept apart from your rated games;{" "}
        <Link to="/progress" className="underline underline-offset-2">compare with your rated clock</Link>.
      </p>
    </section>
  );
}

/** Practice play against a human-like engine (ADR 0039). `?game=<id>` shows a game. */
export default function PlayPage() {
  const [params, setParams] = useSearchParams();
  const overview = usePracticeOverview();
  const linked = linkedStart(params);
  // A start handed over by a link shows the setup, even with a game in progress (starting abandons it).
  const gameId = params.get("game") ?? (linked ? null : overview.data?.current?.id ?? null);

  let body;
  if (overview.isPending) {
    body = <p className="animate-pulse text-sm text-muted-foreground">Loading…</p>;
  } else if (overview.isError) {
    body = (
      <div className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not load practice play: {overview.error.message}</p>
        <button type="button" onClick={() => overview.refetch()} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "mt-2")}>Try again</button>
      </div>
    );
  } else {
    body = (
      <div className="space-y-8">
        {gameId ? (
          <PracticeGameView key={gameId} id={gameId} onNewGame={() => setParams({})} />
        ) : (
          <PracticeSetup overview={overview.data} linked={linked} linkedTimeControl={params.get("tc")} onStarted={(id) => setParams({ game: id })} />
        )}
        <ClockSummary overview={overview.data} />
        <section aria-labelledby="recent-practice" className="space-y-2">
          <h2 id="recent-practice" className="font-semibold">Recent practice games</h2>
          <Recent overview={overview.data} />
        </section>
      </div>
    );
  }

  return (
    <PageShell title="Play">
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        Practise rapid games against an engine that plays like a person at your level, from the start, your repertoire, a course
        line, an endgame, or a position from your own game. Every game is analyzed and can be reviewed; none counts in your
        rated statistics.
      </p>
      {body}
    </PageShell>
  );
}
