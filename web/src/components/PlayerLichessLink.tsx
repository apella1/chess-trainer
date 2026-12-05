import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { linkPlayerLichess, unlinkPlayerLichess } from "@/api/players";
import { ME_QUERY_KEY } from "@/hooks/usePlayer";
import type { Player } from "@/types/players";

/**
 * A followed player's Lichess account on the Players page (ADR 0032): link one so syncing the
 * player imports those games too, or unlink it (the imported games stay).
 */
export default function PlayerLichessLink({ player }: { player: Player }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
  const link = useMutation({
    mutationFn: (username: string) => linkPlayerLichess(player.username, username),
    onSuccess: () => { setName(""); setOpen(false); refresh(); },
  });
  const unlink = useMutation({ mutationFn: () => unlinkPlayerLichess(player.username), onSuccess: refresh });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) link.mutate(name.trim());
  };
  const error = link.error ?? unlink.error;

  return (
    <div className="w-full text-xs">
      {player.lichessUsername ? (
        <p className="text-muted-foreground">
          Lichess: <span className="font-medium text-foreground">lichess.org/@/{player.lichessUsername}</span>, synced with
          this player.{" "}
          <button type="button" onClick={() => unlink.mutate()} disabled={unlink.isPending}
            className="text-primary underline-offset-2 hover:underline disabled:opacity-50">
            {unlink.isPending ? "Unlinking…" : "Unlink"}
          </button>
        </p>
      ) : open ? (
        <form onSubmit={submit} aria-label={`Link a Lichess account to ${player.username}`} className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">Their Lichess username</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} autoFocus
              className="w-44 rounded-md border bg-background px-2 py-1 focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </label>
          <button type="submit" disabled={link.isPending || !name.trim()}
            className="rounded-md border px-2.5 py-1 transition hover:bg-muted disabled:opacity-50">
            {link.isPending ? "Linking…" : "Link"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="text-muted-foreground hover:underline">Cancel</button>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="text-primary underline-offset-2 hover:underline">
          + Add their Lichess account
        </button>
      )}
      {error && <p role="alert" className="mt-1 text-red-700 dark:text-red-400">{error.message}</p>}
    </div>
  );
}
