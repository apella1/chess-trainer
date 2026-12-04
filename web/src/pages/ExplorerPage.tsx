import { Link } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import PageShell from "@/components/PageShell";
import { symbolPieces } from "@/components/chess-pieces";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useExplorer } from "@/hooks/useExplorer";
import { useTheme } from "@/hooks/useTheme";
import { lineToSan } from "@/lib/lines";
import { addFromGameLink } from "@/lib/repertoire";
import { getBoardTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { CommonMistake, ExplorerReport, OpeningFamily } from "@/types/explorer";

const LINK = "text-primary underline-offset-2 hover:underline";

function moveLabel(ply: number, san: string) {
  const n = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${n}. ${san}` : `${n}… ${san}`;
}

function bestSan(m: CommonMistake): string | null {
  if (!m.bestUci) return null;
  try {
    return lineToSan(m.fen, [m.bestUci])[0] ?? m.bestUci;
  } catch {
    return m.bestUci;
  }
}

function MistakeCard({ mistake }: { mistake: CommonMistake }) {
  const { settings } = useTheme();
  const theme = getBoardTheme(settings.boardThemeId);
  const better = bestSan(mistake);
  const blackToMove = mistake.fen.split(" ")[1] === "b";
  const arrows = [
    { startSquare: mistake.uci.slice(0, 2), endSquare: mistake.uci.slice(2, 4), color: "rgba(239,68,68,0.85)" },
    ...(mistake.bestUci
      ? [{ startSquare: mistake.bestUci.slice(0, 2), endSquare: mistake.bestUci.slice(2, 4), color: "rgba(34,197,94,0.85)" }]
      : []),
  ];
  return (
    <li className="flex gap-3 rounded-lg border p-3 text-sm">
      <div className="w-32 shrink-0 sm:w-36" aria-hidden>
        <Chessboard options={{
          id: `explorer-${mistake.exampleGameId}-${mistake.ply}`,
          position: mistake.fen,
          boardOrientation: blackToMove ? "black" : "white",
          allowDragging: false,
          showNotation: false,
          arrows,
          darkSquareStyle: { backgroundColor: theme.darkSquare },
          lightSquareStyle: { backgroundColor: theme.lightSquare },
          ...(settings.pieceStyleId === "symbol" ? { pieces: symbolPieces } : {}),
        }} />
      </div>
      <div className="min-w-0">
        <p className="font-medium">
          <span className="font-mono text-red-700 dark:text-red-400">{moveLabel(mistake.ply, mistake.san)}</span>
          {better && <> · better <span className="font-mono text-emerald-700 dark:text-emerald-400">{better}</span></>}
        </p>
        <p className="mt-1 text-muted-foreground">
          Played as a mistake in {mistake.times} of the {mistake.reached} games that reached this position; it cost
          {" "}{mistake.avgWinPctLoss}% winning chances on average.
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <Link to={`/games/${mistake.exampleGameId}?ply=${mistake.ply}`} className={LINK}>
            See it in a game →
          </Link>
          {mistake.bestUci && (
            <Link to={addFromGameLink("explorer", mistake.fen.split(" ")[1] === "b" ? "black" : "white", mistake.exampleGameId, mistake.ply)}
              className={LINK}>
              Add the better move to your repertoire →
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}

function Family({ family, open }: { family: OpeningFamily; open: boolean }) {
  return (
    <details open={open} className="group rounded-lg border">
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 p-4">
        <span className="text-base font-semibold">{family.name}</span>
        <span className="text-sm text-muted-foreground">
          {family.gameSides} games · {family.mistakesPer100} mistakes per 100 opening moves
        </span>
      </summary>
      <div className="space-y-4 border-t p-4">
        {family.variations.length > 0 && (
          <table className="w-full text-sm">
            <caption className="sr-only">Variations of {family.name}</caption>
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="pb-1 font-medium">Variation</th>
                <th className="pb-1 text-right font-medium">Games</th>
                <th className="pb-1 text-right font-medium">Mistakes / 100 moves</th>
              </tr>
            </thead>
            <tbody>
              {family.variations.map((v) => (
                <tr key={v.name} className="border-t">
                  <td className="py-1.5 pr-2">{v.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{v.gameSides}</td>
                  <td className="py-1.5 text-right tabular-nums">{v.mistakesPer100}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Common mistakes</h3>
          {family.commonMistakes.length > 0 ? (
            <ul className="grid gap-3 lg:grid-cols-2">
              {family.commonMistakes.map((m) => <MistakeCard key={`${m.fen}-${m.uci}`} mistake={m} />)}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No mistake repeats in two or more of these games yet.</p>
          )}
        </div>
      </div>
    </details>
  );
}

function Method({ report }: { report: ExplorerReport }) {
  return (
    <details className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">How this is made</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
        <li>
          The games are your own and your followed players' analyzed chess.com games. Only moves by players rated
          {" "}{report.bandMin}–{report.bandMax - 1} at the time count, on either side of the board.
        </li>
        <li>Only the opening counts: the first {report.openingPlies / 2} moves of each side. Book moves are never mistakes.</li>
        <li>A mistake is a move Stockfish rates a mistake or blunder. The AI writes none of these numbers.</li>
        <li>
          An opening is shown from {report.minGames} games; a common mistake needs {report.minRepeats} games that made it.
          This is your players and their opponents, not every player in the band.
        </li>
        {report.otherSourceGames > 0 && (
          <li>{report.otherSourceGames} Lichess or uploaded games are left out, because their ratings are on another scale.</li>
        )}
      </ul>
    </details>
  );
}

/** /explorer: common opening mistakes of 1000–1399 players (ADR 0030). */
export default function ExplorerPage() {
  const { data, isLoading, isError, refetch } = useExplorer();

  return (
    <PageShell
      title="Openings"
      subtitle={data
        ? `Common opening mistakes of ${data.bandMin}–${data.bandMax - 1} players, from ${data.gameSides.toLocaleString("en-US")} analyzed games played by you, the players you follow, and their opponents`
        : "Common opening mistakes of 1000–1399 players"}
    >
      {isLoading && <p className="text-sm text-muted-foreground">Loading the explorer…</p>}
      {isError && (
        <div role="alert" className="rounded-lg border p-4 text-sm">
          <p>The explorer could not be loaded.</p>
          <button onClick={() => refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3")}>
            Try again
          </button>
        </div>
      )}
      {data && (
        <div className="space-y-4">
          {data.families.length === 0 ? (
            <div className="rounded-lg border p-4 text-sm">
              <p className="font-medium">Not enough games in this rating range yet</p>
              <p className="mt-1 text-muted-foreground">
                {data.gameSides} analyzed games have a player rated {data.bandMin}–{data.bandMax - 1}; an opening needs
                {" "}{data.minGames}. Sync more games, or follow players in this range, and check back once they are analyzed.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to="/games" className={buttonVariants({ size: "sm" })}>Sync games</Link>
                <Link to="/players" className={buttonVariants({ variant: "secondary", size: "sm" })}>Follow players</Link>
              </div>
            </div>
          ) : (
            data.families.map((f, i) => <Family key={f.name} family={f} open={i === 0} />)
          )}
          <p className="text-sm text-muted-foreground">
            Your own opening errors become puzzles too.{" "}
            <Link to="/sessions?focus=opening_error" className={LINK}>Practise opening mistakes →</Link>
          </p>
          <Method report={data} />
        </div>
      )}
    </PageShell>
  );
}
