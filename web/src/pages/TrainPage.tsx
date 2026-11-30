import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { fetchNextPuzzle, fetchPuzzleThemes } from "@/api/puzzles";
import { fetchUsers } from "@/api/users";
import PuzzleBoard from "@/components/PuzzleBoard";
import { STORAGE_KEYS } from "@/lib/brand";

export default function TrainPage() {
  const storedUsername = localStorage.getItem(STORAGE_KEYS.username) ?? "";
  const [searchParams] = useSearchParams();
  const urlTheme = searchParams.get("theme") ?? undefined;
  const [username, setUsername] = useState(storedUsername);
  const [theme, setTheme] = useState<string | undefined>(urlTheme);

  const usersQuery = useQuery({ queryKey: ["users"], queryFn: fetchUsers, staleTime: 60_000 });
  const themesQuery = useQuery({
    queryKey: ["puzzle-themes", username],
    queryFn: () => fetchPuzzleThemes(username),
    enabled: username.length > 0,
    staleTime: 30_000,
  });
  const puzzleQuery = useQuery({
    queryKey: ["puzzle-next", username, theme],
    queryFn: () => fetchNextPuzzle(username, theme),
    enabled: username.length > 0,
    // A new puzzle is fetched only on "Next Puzzle", never mid-solve.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const handleSelectUser = (name: string) => {
    localStorage.setItem(STORAGE_KEYS.username, name);
    setUsername(name);
    setTheme(undefined);
  };

  const users = usersQuery.data ?? [];
  const availableThemes = themesQuery.data ?? [];
  const puzzle = puzzleQuery.data;

  const AccountBar = () => (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Account:</span>
      {users.map((u) => (
        <button key={u.username} onClick={() => handleSelectUser(u.username)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            u.username === username ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
          }`}>
          {u.username} <span className="opacity-60">({u.gameCount})</span>
        </button>
      ))}
    </div>
  );

  const ThemeBar = () => {
    const useful = availableThemes.filter((t) => t !== "other");
    if (useful.length === 0) return null;
    return (
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Theme:</span>
        <button onClick={() => setTheme(undefined)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            !theme ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
          }`}>All</button>
        {useful.map((t) => (
          <button key={t} onClick={() => setTheme(t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
              theme === t ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
            }`}>{t.replace(/_/g, " ")}</button>
        ))}
      </div>
    );
  };

  if (!username) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="mb-6 text-2xl font-bold">Train</h1>
        <AccountBar />
        <p className="text-sm text-muted-foreground">Select an account above to start solving puzzles.</p>
      </div>
    );
  }

  if (puzzleQuery.isFetching) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="mb-6 text-2xl font-bold">Train</h1>
        <AccountBar />
        <ThemeBar />
        <p className="animate-pulse text-sm text-muted-foreground">Loading puzzle…</p>
      </div>
    );
  }

  if (puzzleQuery.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="mb-6 text-2xl font-bold">Train</h1>
        <AccountBar />
        <div className="rounded-lg border p-6 text-center">
          <p className="font-medium">Could not load a puzzle</p>
          <p className="mt-2 text-sm text-muted-foreground">Check that the API is running on the Status page.</p>
          <div className="mt-3 flex justify-center gap-4 text-sm">
            <button onClick={() => puzzleQuery.refetch()} className="text-primary underline-offset-2 hover:underline">
              Try again
            </button>
            <Link to="/status" className="text-muted-foreground underline-offset-2 hover:underline">Status</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!puzzle) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="mb-6 text-2xl font-bold">Train</h1>
        <AccountBar />
        <ThemeBar />
        <div className="rounded-lg border p-6 text-center">
          <p className="font-medium">No puzzles{theme ? ` for "${theme.replace(/_/g, " ")}"` : ""} for <span className="font-mono">{username}</span></p>
          <p className="mt-2 text-sm text-muted-foreground">
            {theme ? "Try a different theme, or " : ""}Games need to be synced and analyzed first.
          </p>
          <div className="mt-3 flex justify-center gap-4 text-sm">
            {theme && (
              <button onClick={() => setTheme(undefined)} className="text-primary underline-offset-2 hover:underline">
                Show all themes
              </button>
            )}
            {theme ? (
              <Link to="/weaknesses" className="text-muted-foreground underline-offset-2 hover:underline">
                Back to Weaknesses
              </Link>
            ) : (
              <Link to="/sessions" className="text-muted-foreground underline-offset-2 hover:underline">
                Review due puzzles in Sessions
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">Train</h1>
          {theme && (
            <Link to="/weaknesses" className="text-xs text-muted-foreground hover:text-foreground">
              ← Back to Weaknesses
            </Link>
          )}
        </div>
        <span className="text-xs text-muted-foreground">{username}</span>
      </div>

      <AccountBar />
      <ThemeBar />

      <PuzzleBoard
        key={puzzle.id}
        puzzle={puzzle}
        username={username}
        footer="From your own games"
        actions={(status) => status !== "playing" && (
          <button onClick={() => puzzleQuery.refetch()}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90">
            Next Puzzle →
          </button>
        )}
      />
    </div>
  );
}
