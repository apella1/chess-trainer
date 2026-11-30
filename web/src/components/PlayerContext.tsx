import { Link } from "react-router-dom";
import { Eye } from "lucide-react";
import { selectPlayer, useCurrentPlayer, useMe } from "@/hooks/usePlayer";

/**
 * Says whose games a page is showing when it is not yours: a player you follow (ADR 0017). Their
 * games, reviews, and weaknesses are theirs; puzzles from them train you, and your attempts,
 * boxes, and sessions stay on your account. Renders nothing for your own player.
 */
export default function PlayerContext() {
  const player = useCurrentPlayer();
  const { data: me } = useMe();
  if (!player || player.relation !== "following") return null;
  const self = me?.players.find((p) => p.relation === "self");
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
      <Eye size={16} aria-hidden className="shrink-0 text-primary" />
      <span>
        Scouting <span className="font-medium">{player.displayName}</span>, a player you follow. Puzzles from
        their mistakes train you; your progress stays on your account.
      </span>
      <span className="ml-auto flex gap-3 text-xs">
        <Link to="/players" className="text-muted-foreground underline-offset-2 hover:underline">Players</Link>
        {self && (
          <button onClick={() => selectPlayer(null)} className="text-primary underline-offset-2 hover:underline">
            Back to my games
          </button>
        )}
      </span>
    </div>
  );
}
