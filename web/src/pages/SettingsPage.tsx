import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import { fetchUsers } from "@/api/users";
import PageShell from "@/components/PageShell";
import Switch from "@/components/Switch";
import { symbolPieces } from "@/components/chess-pieces";
import { saveUsername, useUsername } from "@/hooks/useUsername";
import { useTheme } from "@/hooks/useTheme";
import { saveDarkMode, savePreferences, useDarkMode, usePreferences } from "@/lib/preferences";
import { playSound } from "@/lib/sound";
import { BOARD_THEMES, PIECE_STYLES, getBoardTheme } from "@/lib/theme";

const PREVIEW_FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 rounded-lg border p-4" aria-labelledby={`settings-${title}`}>
      <h2 id={`settings-${title}`} className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** /settings: the active user (a switcher until accounts arrive in Phase 8), board, sound, theme. */
export default function SettingsPage() {
  const username = useUsername();
  const usersQuery = useQuery({ queryKey: ["users"], queryFn: fetchUsers, staleTime: 60_000 });
  const { settings: theme, update: updateTheme } = useTheme();
  const prefs = usePreferences();
  const dark = useDarkMode();
  const boardTheme = getBoardTheme(theme.boardThemeId);

  return (
    <PageShell title="Settings" subtitle="Stored in this browser" maxWidth="md">
      <Section title="Account">
        {usersQuery.isPending && <p className="animate-pulse text-sm text-muted-foreground">Loading accounts…</p>}
        {usersQuery.isError && <p className="text-sm text-red-600">Could not load accounts. Check that the API is running.</p>}
        {usersQuery.data && usersQuery.data.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No accounts yet. <Link to="/games" className="text-primary underline-offset-2 hover:underline">Sync your chess.com games</Link> to get started.
          </p>
        )}
        {usersQuery.data && usersQuery.data.length > 0 && (
          <>
            <p className="mb-2 text-xs text-muted-foreground">Every page shows this account&apos;s games and training.</p>
            <div role="radiogroup" aria-label="Active account" className="flex flex-wrap gap-2">
              {usersQuery.data.map((u) => (
                <button
                  key={u.username}
                  role="radio"
                  aria-checked={u.username === username}
                  onClick={() => saveUsername(u.username)}
                  className={`rounded-full border px-3 py-1 text-sm font-medium transition ${
                    u.username === username ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                  }`}
                >
                  {u.username}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Another account? <Link to="/games" className="text-primary underline-offset-2 hover:underline">Sync it on Games</Link>.
            </p>
          </>
        )}
      </Section>

      <Section title="Board">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="w-full max-w-48 shrink-0" aria-hidden>
            <Chessboard options={{
              id: "settings-preview",
              position: PREVIEW_FEN,
              allowDragging: false,
              showNotation: prefs.coordinates,
              darkSquareStyle: { backgroundColor: boardTheme.darkSquare },
              lightSquareStyle: { backgroundColor: boardTheme.lightSquare },
              ...(theme.pieceStyleId === "symbol" ? { pieces: symbolPieces } : {}),
            }} />
          </div>
          <div className="flex-1">
            <label htmlFor="board-theme" className="text-sm font-medium">Board theme</label>
            <select
              id="board-theme"
              value={theme.boardThemeId}
              onChange={(e) => updateTheme({ ...theme, boardThemeId: e.target.value })}
              className="mt-1 block w-full rounded border bg-background px-2 py-1.5 text-sm"
            >
              {BOARD_THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <label htmlFor="piece-style" className="mt-3 block text-sm font-medium">Pieces</label>
            <select
              id="piece-style"
              value={theme.pieceStyleId}
              onChange={(e) => updateTheme({ ...theme, pieceStyleId: e.target.value })}
              className="mt-1 block w-full rounded border bg-background px-2 py-1.5 text-sm"
            >
              {PIECE_STYLES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <Switch
              id="coordinates"
              label="Coordinates"
              description="Show rank and file labels on boards."
              checked={prefs.coordinates}
              onChange={(coordinates) => savePreferences({ ...prefs, coordinates })}
            />
          </div>
        </div>
      </Section>

      <Section title="Sound">
        <Switch
          id="sound"
          label="Sound effects"
          description="Short tones for your move, a correct or wrong answer, and a drill running out of time."
          checked={prefs.sound}
          onChange={(sound) => {
            savePreferences({ ...prefs, sound });
            if (sound) playSound("correct", true);
          }}
        />
        <button
          onClick={() => playSound("move", true)}
          className="rounded-lg border px-3 py-1.5 text-sm transition hover:bg-muted"
        >
          Play a test tone
        </button>
      </Section>

      <Section title="Appearance">
        <Switch
          id="dark-mode"
          label="Dark mode"
          checked={dark}
          onChange={saveDarkMode}
        />
      </Section>

      <p className="text-sm text-muted-foreground">
        Ready to practise? <Link to="/sessions" className="text-primary underline-offset-2 hover:underline">Go to today&apos;s session →</Link>
      </p>
    </PageShell>
  );
}
