import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { RefreshCw, Search, UserMinus } from "lucide-react";
import { unfollowPlayer } from "@/api/players";
import { fetchSyncProgress, startSync } from "@/api/sync";
import { ME_QUERY_KEY, selectPlayer, useCurrentPlayer, useMe } from "@/hooks/usePlayer";
import { setActiveSyncId } from "@/lib/activeSync";
import { POLLING } from "@/lib/polling";
import type { Player } from "@/types/players";
import { buttonVariants } from "@/components/ui/buttonVariants";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PlayerLichessLink from "@/components/PlayerLichessLink";

const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,25}$/;

/** One sync at a time from this page; its progress shows on the player's row. */
function useSync() {
  const queryClient = useQueryClient();
  const [sync, setSync] = useState<{ id: string; username: string } | null>(null);
  const start = useMutation({
    mutationFn: startSync,
    onSuccess: (res) => {
      setSync({ id: res.syncId, username: res.username });
      setActiveSyncId(res.syncId); // the header pill follows it on every page
      queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }); // a new player is now followed
    },
  });
  const progress = useQuery({
    queryKey: ["sync-progress", sync?.id],
    queryFn: () => fetchSyncProgress(sync!.id),
    enabled: sync !== null,
    refetchInterval: (q) => (q.state.data?.status === "running" ? POLLING.SYNC_PROGRESS : false),
  });
  const status = progress.data?.status;
  useEffect(() => {
    if (status && status !== "running") queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [status, queryClient]);
  return { start, sync, progress: progress.data };
}

function PlayerRow({ player, viewing, syncing, syncLabel, onSync, onScout, onUnfollow }: {
  player: Player;
  viewing: boolean;
  syncing: boolean;
  syncLabel: string | null;
  onSync: () => void;
  onScout: (to: string) => void;
  onUnfollow: () => void;
}) {
  const self = player.relation === "self";
  const source = player.lichessUsername ? "chess.com and Lichess" : "chess.com";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {player.displayName}
          {self && <span className="ml-2 rounded bg-muted px-1.5 text-[11px] text-muted-foreground">you</span>}
          {viewing && <span className="ml-2 rounded bg-primary/10 px-1.5 text-[11px] text-primary">viewing</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          chess.com/{player.username}
          {self && player.lichessUsername && <> · lichess.org/@/{player.lichessUsername}</>}
          {" "}· {player.gameCount} {player.gameCount === 1 ? "game" : "games"}
          {syncLabel && <span className="ml-2 text-foreground">{syncLabel}</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button onClick={() => onScout("/weaknesses")}
          className={buttonVariants({ size: "sm" })}>
          <Search size={13} aria-hidden /> {self ? "My weaknesses" : "Scout"}
        </button>
        <button onClick={() => onScout("/games")} className="rounded-md border px-3 py-1.5 text-xs transition hover:bg-muted">Games</button>
        <button onClick={() => onScout("/sessions")} className="rounded-md border px-3 py-1.5 text-xs transition hover:bg-muted">Train</button>
        <button onClick={onSync} disabled={syncing} aria-label={`Sync ${player.username} from ${source}`} title={`Sync from ${source}`}
          className="rounded-md border p-1.5 text-muted-foreground transition hover:bg-muted disabled:opacity-40">
          <RefreshCw size={14} aria-hidden className={syncing ? "animate-spin" : undefined} />
        </button>
        {!self && (
          <button onClick={onUnfollow} aria-label={`Unfollow ${player.username}`} title="Unfollow"
            className="rounded-md border p-1.5 text-muted-foreground transition hover:bg-muted hover:text-red-600">
            <UserMinus size={14} aria-hidden />
          </button>
        )}
      </div>
      {!self && <PlayerLichessLink player={player} />}
    </li>
  );
}

/**
 * Your chess.com player and the players you study (ADR 0017). Following an opponent imports their
 * games so you can scout their weaknesses and train on puzzles from their mistakes.
 */
export default function PlayersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const me = useMe();
  const viewing = useCurrentPlayer();
  const [name, setName] = useState("");
  const [confirmUnfollow, setConfirmUnfollow] = useState<string | null>(null);
  const { start, sync, progress } = useSync();

  const unfollow = useMutation({
    mutationFn: unfollowPlayer,
    onSuccess: (_, username) => {
      if (viewing?.username === username) selectPlayer(null);
      queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });

  const valid = USERNAME_PATTERN.test(name.trim());
  const follow = (e: FormEvent) => {
    e.preventDefault();
    if (valid) start.mutate(name.trim(), { onSuccess: () => setName("") });
  };
  const scout = (username: string, to: string) => {
    selectPlayer(username);
    navigate(to);
  };

  const players = me.data?.players ?? [];
  const following = players.filter((p) => p.relation === "following");
  const syncLabel = (username: string): string | null => {
    if (!sync || sync.username !== username || !progress) return sync?.username === username ? "Starting sync…" : null;
    if (progress.status === "running") return `Syncing… ${progress.newGames} new`;
    if (progress.status === "done") {
      const total = progress.newGames; // includes the Lichess games
      const lichess = progress.lichessNewGames ? ` (${progress.lichessNewGames} from Lichess)` : "";
      const lichessError = progress.lichessError ? `; Lichess: ${progress.lichessError}` : "";
      return `Synced: ${total} new ${total === 1 ? "game" : "games"}${lichess}, analysis queued${lichessError}`;
    }
    return `Sync failed${progress.error ? `: ${progress.error}` : ""}`;
  };
  const row = (p: Player) => (
    <PlayerRow
      key={p.username}
      player={p}
      viewing={viewing?.username === p.username}
      syncing={start.isPending || (sync?.username === p.username && progress?.status === "running")}
      syncLabel={syncLabel(p.username)}
      onSync={() => start.mutate(p.username)}
      onScout={(to) => scout(p.username, to)}
      onUnfollow={() => setConfirmUnfollow(p.username)}
    />
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold">Players</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Follow opponents to scout their games and weaknesses, and train on puzzles from their mistakes.
        Your attempts and review schedule always stay yours.
      </p>

      <form onSubmit={follow} className="mt-6 flex gap-2">
        <label htmlFor="follow-username" className="sr-only">chess.com username to follow</label>
        <input id="follow-username" type="text" placeholder="chess.com username" value={name} autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
        <button type="submit" disabled={!valid || start.isPending}
          className={buttonVariants({ size: "md" })}>
          {start.isPending ? "Following…" : "Follow & import"}
        </button>
      </form>
      {name.trim() && !valid && (
        <p className="mt-1 text-xs text-muted-foreground">chess.com usernames are 3–25 letters, digits, - or _.</p>
      )}
      {start.isError && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{start.error.message}</p>}
      {unfollow.isError && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{unfollow.error.message}</p>}

      {me.isPending && <p className="mt-6 animate-pulse text-sm text-muted-foreground">Loading players…</p>}

      {players.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-muted-foreground">You</h2>
          <ul className="divide-y rounded-lg border">{players.filter((p) => p.relation === "self").map(row)}</ul>

          <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Following ({following.length})
          </h2>
          {following.length > 0 ? (
            <ul className="divide-y rounded-lg border">{following.map(row)}</ul>
          ) : (
            <div className="rounded-lg border p-6 text-center text-sm">
              <p className="font-medium">You are not following anyone yet</p>
              <p className="mt-1 text-muted-foreground">
                Enter an opponent's chess.com username above. Their games are imported and analyzed, then{" "}
                <Link to="/weaknesses" className="text-primary underline-offset-2 hover:underline">their weaknesses</Link> and puzzles appear here.
              </p>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmUnfollow != null}
        title={`Stop following ${confirmUnfollow ?? ""}?`}
        confirmLabel="Stop following"
        destructive
        onCancel={() => setConfirmUnfollow(null)}
        onConfirm={() => {
          if (confirmUnfollow) unfollow.mutate(confirmUnfollow);
          setConfirmUnfollow(null);
        }}
      >
        Their games and analysis stay. You can follow them again any time.
      </ConfirmDialog>
    </div>
  );
}
