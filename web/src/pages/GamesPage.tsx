import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { fetchGames } from "@/api/games";
import { startSync, fetchSyncProgress } from "@/api/sync";
import { POLLING } from "@/lib/polling";
import PlayerContext from "@/components/PlayerContext";
import { useCurrentPlayer } from "@/hooks/usePlayer";
import { setActiveSyncId } from "@/lib/activeSync";
import JobProgress from "@/components/JobProgress";
import Pagination from "@/components/Pagination";
import ReviewQueue from "@/components/ReviewQueue";
import { usePlan } from "@/hooks/usePlan";
import { cn } from "@/lib/utils";
import type { GameSummary, PagedGames } from "@/types/games";
import type { SyncProgress } from "@/types/sync";
import { buttonVariants } from "@/components/ui/buttonVariants";

function ResultBadge({ result }: { result: string | null }) {
  if (!result) return <span className="text-muted-foreground">—</span>;
  const styles: Record<string, string> = {
    win: "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 border-green-200 dark:border-green-900",
    loss: "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-900",
    draw: "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900",
  };
  const labels: Record<string, string> = { win: "Win", loss: "Loss", draw: "Draw" };
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${styles[result] ?? ""}`}>
      {labels[result] ?? result}
    </span>
  );
}

function ColorDot({ color }: { color: string | null }) {
  if (!color) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1 capitalize text-sm">
      <span
        className="inline-block h-2.5 w-2.5 rounded-full border"
        style={{ backgroundColor: color === "white" ? "#f8fafc" : "#1e293b", borderColor: "#94a3b8" }}
      />
      {color}
    </span>
  );
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric",
  });
}

function SyncProgressDisplay({ progress }: { progress: SyncProgress }) {
  const pct = progress.archivesTotal > 0
    ? Math.round((progress.archivesProcessed / progress.archivesTotal) * 100)
    : 0;
  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm dark:border-blue-900 dark:bg-blue-950">
      <div className="flex items-center justify-between">
        <span className="font-medium text-blue-900 dark:text-blue-100">
          Syncing {progress.username}…
          {progress.status === "done" && " ✓ Complete"}
          {progress.status === "failed" && " ✗ Failed"}
        </span>
        <span className="text-blue-700 dark:text-blue-300">{pct}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-blue-100 dark:bg-blue-900">
        <div
          className="h-full rounded bg-blue-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-2 flex gap-4 text-xs text-blue-700 dark:text-blue-300">
        <span>Archives {progress.archivesProcessed}/{progress.archivesTotal}</span>
        <span>Games found: {progress.gamesFound}</span>
        <span className="font-semibold">New: {progress.newGames}</span>
        {progress.lichessNewGames > 0 && <span>from Lichess: {progress.lichessNewGames}</span>}
      </div>
      {progress.status === "failed" && progress.error && (
        <p className="mt-1 text-xs text-red-700 dark:text-red-400">{progress.error}</p>
      )}
      {progress.lichessError && (
        <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-400">{progress.lichessError} Your chess.com games were synced.</p>
      )}
    </div>
  );
}

export default function GamesPage() {
  const navigate = useNavigate();
  const player = useCurrentPlayer();
  const username = player?.username ?? "";
  const [syncId, setSyncId] = useState<string | null>(null);
  const [filters, setFilters] = useState({ result: "", color: "", timeClass: "" });
  const [page, setPage] = useState(0);
  // To review (ADR 0036) is your own player's queue; followed players only have All games.
  const [params, setParams] = useSearchParams();
  const own = player?.relation === "self";
  const tab = own && params.get("tab") === "review" ? "review" : "all";
  const toReview = usePlan().data?.reviewQueue;

  const gamesQuery = useQuery({
    queryKey: ["games", username, filters, page],
    queryFn: () => fetchGames(username, {
      result: filters.result || undefined,
      color: filters.color || undefined,
      timeClass: filters.timeClass || undefined,
      page,
      size: 20,
    }),
    enabled: username.length > 0,
  });

  const syncMutation = useMutation({
    mutationFn: (name: string) => startSync(name),
    onSuccess: (res) => {
      setSyncId(res.syncId);
      setActiveSyncId(res.syncId); // the header activity pill follows it from any page
    },
  });

  const syncProgressQuery = useQuery({
    queryKey: ["sync-progress", syncId],
    queryFn: () => fetchSyncProgress(syncId!),
    enabled: syncId !== null,
    refetchInterval: (q) => {
      const data = q.state.data;
      return data?.status === "running" ? POLLING.SYNC_PROGRESS : false;
    },
  });

  const handleSync = () => {
    if (username) syncMutation.mutate(username);
  };

  const handleSyncDone = () => {
    setSyncId(null);
    gamesQuery.refetch();
  };

  if (syncProgressQuery.data?.status === "done" && syncId) {
    setTimeout(handleSyncDone, 2000);
  }

  const games: PagedGames | undefined = gamesQuery.data;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Games</h1>
        {games && (
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">{games.totalElements} total</span>
            <JobProgress />
          </div>
        )}
      </div>

      <PlayerContext />

      {/* Sync: import new games of the player being viewed */}
      {player && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm">
          <span className="flex-1 text-muted-foreground">
            Games of <span className="font-medium text-foreground">{player.displayName}</span> from chess.com/{player.username}
            {player.lichessUsername ? <> and lichess.org/@/{player.lichessUsername}</> : player.relation === "self" && (
              <> · <Link to="/settings" className="underline-offset-2 hover:underline">Play on Lichess too? Link it</Link></>
            )}
          </span>
          <button
            onClick={handleSync}
            disabled={syncMutation.isPending || syncProgressQuery.data?.status === "running"}
            className={buttonVariants({ size: "sm" })}
          >
            {syncMutation.isPending ? "Starting…" : "Sync new games"}
          </button>
          <Link to="/players" className="text-xs text-muted-foreground underline-offset-2 hover:underline">Follow another player</Link>
        </div>
      )}
      {syncMutation.isError && <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">{syncMutation.error.message}</p>}

      {/* Sync progress */}
      {syncProgressQuery.data && (
        <div className="mb-6">
          <SyncProgressDisplay progress={syncProgressQuery.data} />
        </div>
      )}

      {own && (
        <div role="tablist" aria-label="Game lists" className="mb-4 flex gap-1 border-b">
          {[{ id: "all", label: "All games" }, { id: "review", label: toReview ? `To review (${toReview})` : "To review" }].map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setParams(t.id === "all" ? {} : { tab: t.id }, { replace: true })}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition",
                tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {tab === "review" ? (
        <div role="tabpanel" id="panel-review" aria-labelledby="tab-review"><ReviewQueue /></div>
      ) : (<>
      {/* Filters */}
      {username && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {[
            { label: "All", value: "" },
            { label: "Wins", value: "win" },
            { label: "Losses", value: "loss" },
            { label: "Draws", value: "draw" },
          ].map((r) => (
            <button
              key={r.value}
              onClick={() => { setFilters({ ...filters, result: r.value }); setPage(0); }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                filters.result === r.value
                  ? "bg-primary text-primary-foreground"
                  : "border hover:bg-muted"
              }`}
            >
              {r.label}
            </button>
          ))}
          <span className="w-px bg-border" />
          <select
            value={filters.color}
            onChange={(e) => { setFilters({ ...filters, color: e.target.value }); setPage(0); }}
            className="rounded-full border bg-background px-3 py-1 text-xs"
          >
            <option value="">All colors</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
          <select
            value={filters.timeClass}
            onChange={(e) => { setFilters({ ...filters, timeClass: e.target.value }); setPage(0); }}
            className="rounded-full border bg-background px-3 py-1 text-xs"
          >
            <option value="">All types</option>
            <option value="rapid">Rapid</option>
            <option value="blitz">Blitz</option>
            <option value="bullet">Bullet</option>
            <option value="daily">Daily</option>
          </select>
        </div>
      )}

      {/* Games list */}
      {gamesQuery.isLoading && (
        <div className="py-12 text-center text-sm text-muted-foreground">Loading games…</div>
      )}
      {gamesQuery.isError && (
        <div className="py-12 text-center text-sm text-red-700 dark:text-red-400">Error loading games.</div>
      )}
      {games && games.content.length === 0 && (
        <div className="py-12 text-center text-sm text-muted-foreground">
          No games yet. Use <span className="font-medium">Sync new games</span> above to import them from chess.com (and Lichess, if you linked it in Settings).
        </div>
      )}

      {games && games.content.length > 0 && (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Opponent</th>
                <th className="px-4 py-2.5 font-medium">Color</th>
                <th className="px-4 py-2.5 font-medium">Result</th>
                <th className="px-4 py-2.5 font-medium">Opening</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
              </tr>
            </thead>
            <tbody>
              {games.content.map((game: GameSummary, i: number) => (
                <tr
                  key={game.id}
                  onClick={() => navigate(`/games/${game.id}`)}
                  className={`cursor-pointer border-b transition hover:bg-muted/40 ${
                    i % 2 === 1 ? "bg-muted/20" : ""
                  }`}
                >
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(game.playedAt)}</td>
                  <td className="px-4 py-2.5 font-medium">
                    {game.oppUsername ?? "—"}
                    {game.source === "lichess" && (
                      <span title="Lichess game" className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-secondary-foreground">
                        Lichess
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5"><ColorDot color={game.userColor} /></td>
                  <td className="px-4 py-2.5"><ResultBadge result={game.result} /></td>
                  <td className="px-4 py-2.5 max-w-48 truncate text-muted-foreground">
                    {game.openingName ?? "—"}
                  </td>
                  <td className="px-4 py-2.5 capitalize text-muted-foreground">{game.timeClass ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {games && games.totalPages > 1 && (
        <Pagination
          page={games.page}
          totalPages={games.totalPages}
          totalElements={games.totalElements}
          pageSize={20}
          onPage={setPage}
        />
      )}
      </>)}
    </div>
  );
}
