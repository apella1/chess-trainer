import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronDown, UserPlus } from "lucide-react";
import { selectPlayer, useCurrentPlayer, useMe } from "@/hooks/usePlayer";

/**
 * Header control for whose games the app shows: you, or a player you follow (ADR 0017). A small
 * disclosure menu; Esc and outside clicks close it, and focus returns to the button.
 */
export default function PlayerSwitcher() {
  const { data: me } = useMe();
  const current = useCurrentPlayer();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!me || !current) return null;
  const choose = (username: string) => {
    selectPlayer(username);
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Viewing ${current.displayName}. Switch player`}
        className="flex min-w-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm transition hover:bg-muted"
      >
        <span className="truncate font-medium">{current.displayName}</span>
        {current.relation === "following" && (
          <span className="hidden rounded bg-primary/10 px-1.5 text-[11px] text-primary sm:inline">following</span>
        )}
        <ChevronDown size={14} aria-hidden className="shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute left-0 z-20 mt-1 w-64 rounded-lg border bg-background p-1 shadow-lg">
          <ul aria-label="Players">
            {me.players.map((p, i) => (
              <li key={p.username}>
                {i === 1 && <p className="px-2.5 pb-1 pt-2 text-[11px] uppercase tracking-wide text-muted-foreground">Following</p>}
                <button
                  onClick={() => choose(p.username)}
                  aria-current={p.username === current.username ? "true" : undefined}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-muted"
                >
                  <span className="flex-1 truncate">
                    {p.displayName}
                    {p.relation === "self" && <span className="text-muted-foreground"> (you)</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{p.gameCount}</span>
                  {p.username === current.username && <Check size={14} aria-hidden className="text-primary" />}
                </button>
              </li>
            ))}
          </ul>
          <Link
            to="/players"
            onClick={() => setOpen(false)}
            className="mt-1 flex items-center gap-2 rounded-md border-t px-2.5 py-2 text-sm text-primary hover:bg-muted"
          >
            <UserPlus size={14} aria-hidden /> Follow a player
          </Link>
        </div>
      )}
    </div>
  );
}
