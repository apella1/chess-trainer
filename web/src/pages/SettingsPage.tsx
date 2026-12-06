import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import Board from "@/components/Board";
import { changePassword } from "@/api/auth";
import PageShell from "@/components/PageShell";
import DataExportSection from "@/components/DataExportSection";
import LichessLinkSection from "@/components/LichessLinkSection";
import Switch from "@/components/Switch";
import { useMe } from "@/hooks/usePlayer";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { APP, ATTRIBUTION } from "@/lib/brand";
import { TEXT_SIZES, TEXT_SIZE_LABEL, saveDarkMode, savePreferences, useDarkMode, usePreferences } from "@/lib/preferences";
import { playSound } from "@/lib/sound";
import { BOARD_THEMES, PIECE_STYLES } from "@/lib/theme";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_CHARS } from "@/types/auth";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

const PREVIEW_FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-6 rounded-lg border p-4" aria-labelledby={`settings-${title}`}>
      <h2 id={`settings-${title}`} className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const INPUT =
  "w-full rounded-lg border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

function AccountSection() {
  const { data: me } = useMe();
  const signOut = useSignOut();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const change = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setCurrent("");
      setNext("");
    },
  });
  const tooLong = new TextEncoder().encode(next).length > PASSWORD_MAX_BYTES;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!tooLong) change.mutate({ currentPassword: current, newPassword: next });
  };
  if (!me) return null;
  const self = me.players.find((p) => p.relation === "self");

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd>{me.displayName}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd className="break-all">{me.email}</dd>
        {self && (
          <>
            <dt className="text-muted-foreground">chess.com</dt>
            <dd>{self.username}</dd>
            {self.lichessUsername && (
              <>
                <dt className="text-muted-foreground">Lichess</dt>
                <dd>{self.lichessUsername}</dd>
              </>
            )}
          </>
        )}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        Following {me.players.length - 1} {me.players.length - 1 === 1 ? "player" : "players"}.{" "}
        <Link to="/players" className="text-primary underline-offset-2 hover:underline">Manage players</Link>
      </p>

      {self && <LichessLinkSection self={self} />}

      <form onSubmit={submit} className="mt-4 space-y-2 border-t pt-4" aria-label="Change password">
        <p className="text-sm font-medium">Change password</p>
        <label className="block text-xs">
          <span className="text-muted-foreground">Current password</span>
          <input type="password" required autoComplete="current-password" value={current}
            onChange={(e) => setCurrent(e.target.value)} className={INPUT} />
        </label>
        <label className="block text-xs">
          <span className="text-muted-foreground">New password (at least {PASSWORD_MIN_CHARS} characters)</span>
          <input type="password" required minLength={PASSWORD_MIN_CHARS} autoComplete="new-password" value={next}
            onChange={(e) => setNext(e.target.value)} className={INPUT} />
        </label>
        {tooLong && <p role="alert" className="text-xs text-red-700 dark:text-red-400">At most {PASSWORD_MAX_BYTES} bytes.</p>}
        {change.isError && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{change.error.message}</p>}
        {change.isSuccess && <p role="status" className="text-xs text-green-700 dark:text-green-400">Password changed. Other devices were signed out.</p>}
        <button type="submit" disabled={change.isPending || tooLong}
          className={buttonVariants({ variant: "secondary", size: "sm" })}>
          {change.isPending ? "Saving…" : "Change password"}
        </button>
      </form>

      <button onClick={() => signOut.mutate()} disabled={signOut.isPending}
        className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-4 text-red-700 dark:text-red-400")}>
        Sign out
      </button>
    </>
  );
}

/** /settings: your account, board, sound, and theme. */
export default function SettingsPage() {
  const { settings: theme, update: updateTheme } = useTheme();
  const prefs = usePreferences();
  const dark = useDarkMode();

  return (
    <PageShell title="Settings" subtitle="Your account, your data, and this browser's preferences" maxWidth="md">
      <Section title="Account">
        <AccountSection />
      </Section>

      <Section title="Your data">
        <DataExportSection />
      </Section>

      <Section title="Board">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="w-full max-w-48 shrink-0" aria-hidden>
            <Board fen={PREVIEW_FEN} label="Board preview" decorative options={{ allowDragging: false }} />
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
          className={buttonVariants({ variant: "secondary", size: "sm" })}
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
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">Text size</legend>
          <p className="text-xs text-muted-foreground">Makes all text in the app bigger, on every page.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {TEXT_SIZES.map((size) => (
              <label key={size} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="text-size" value={size} checked={prefs.textSize === size}
                  onChange={() => savePreferences({ ...prefs, textSize: size })} className="accent-primary" />
                <span className={size === "default" ? "text-sm" : size === "large" ? "text-base" : "text-lg"}>{TEXT_SIZE_LABEL[size]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <p className="text-sm text-muted-foreground">
        Ready to practise? <Link to="/sessions" className="text-primary underline-offset-2 hover:underline">Go to today&apos;s session →</Link>
      </p>
      <Section title="About">
        <p className="text-sm text-muted-foreground">
          {APP.name} is free software under the {ATTRIBUTION.license}. It uses {ATTRIBUTION.engines}, both under
          the {ATTRIBUTION.license}. {ATTRIBUTION.data} Your data stays on this computer.
        </p>
        <p className="mt-2 text-sm">
          <Link to="/licenses" className="text-primary underline-offset-2 hover:underline">
            Licenses and privacy →
          </Link>
        </p>
      </Section>
    </PageShell>
  );
}
