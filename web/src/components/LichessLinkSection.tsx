import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { linkLichess, unlinkLichess } from "@/api/players";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { ME_QUERY_KEY } from "@/hooks/usePlayer";
import { cn } from "@/lib/utils";
import type { Player } from "@/types/players";

const INPUT =
  "w-full rounded-lg border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

/** Settings → Account → Lichess account: link one so syncing imports its games too (ADR 0028). */
export default function LichessLinkSection({ self }: { self: Player }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
  const link = useMutation({ mutationFn: linkLichess, onSuccess: () => { setName(""); refresh(); } });
  const unlink = useMutation({ mutationFn: unlinkLichess, onSuccess: refresh });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) link.mutate(name.trim());
  };

  return (
    <div className="mt-4 border-t pt-4 text-sm">
      <p className="font-medium">Lichess account</p>
      {self.lichessUsername ? (
        <>
          <p className="mt-1 text-muted-foreground">
            Linked to <span className="font-medium text-foreground">lichess.org/@/{self.lichessUsername}</span>.{" "}
            <span className="font-medium text-foreground">Sync new games</span> imports its standard games along with
            your chess.com games, and they are analyzed the same way.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link to="/games" className={buttonVariants({ size: "sm" })}>Sync on the Games page →</Link>
            <button onClick={() => unlink.mutate()} disabled={unlink.isPending}
              className={buttonVariants({ variant: "secondary", size: "sm" })}>
              {unlink.isPending ? "Unlinking…" : "Unlink"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Unlinking keeps the Lichess games already imported.</p>
        </>
      ) : (
        <form onSubmit={submit} aria-label="Link a Lichess account" className="mt-1">
          <p className="text-muted-foreground">
            Play on Lichess too? Link your account and its games join your history, weaknesses, and puzzles.
          </p>
          <label className="mt-2 block text-xs">
            <span className="text-muted-foreground">Lichess username</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false}
              className={INPUT} />
          </label>
          <button type="submit" disabled={link.isPending || !name.trim()}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
            {link.isPending ? "Linking…" : "Link"}
          </button>
        </form>
      )}
      {(link.isError || unlink.isError) && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-400">{(link.error ?? unlink.error)?.message}</p>
      )}
    </div>
  );
}
