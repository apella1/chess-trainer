import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { login, register } from "@/api/auth";
import { startSync } from "@/api/sync";
import { ME_QUERY_KEY, selectPlayer } from "@/hooks/usePlayer";
import { APP } from "@/lib/brand";
import { setActiveSyncId } from "@/lib/activeSync";
import { safeNext } from "@/lib/auth";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_CHARS, type Me } from "@/types/auth";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

const INPUT =
  "w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

/** A labelled input. A hint gets id `${hintId}`; the input points at it with aria-describedby. */
function Field({ label, hint, hintId, children }: { label: string; hint?: string; hintId?: string; children: ReactNode }) {
  return (
    <div className="text-sm">
      <label className="block">
        <span className="mb-1 block font-medium">{label}</span>
        {children}
      </label>
      {hint && <p id={hintId} className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function AuthCard({ title, subtitle, children, footer }: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-sm px-4 py-12">
      <div className="mb-6 text-center">
        <div aria-hidden className="mb-2 text-4xl">{APP.icon}</div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      <div className="rounded-lg border p-5">{children}</div>
      <p className="mt-4 text-center text-sm text-muted-foreground">{footer}</p>
    </div>
  );
}

/** After signing in: drop anything cached for a previous account, then go where the user was headed. */
function useSignedIn() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return (me: Me) => {
    queryClient.clear();
    selectPlayer(null); // start on your own games
    queryClient.setQueryData(ME_QUERY_KEY, me);
    navigate(safeNext(params.get("next")), { replace: true });
  };
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [params] = useSearchParams();
  const onSignedIn = useSignedIn();
  const mutation = useMutation({ mutationFn: login, onSuccess: onSignedIn });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    mutation.mutate({ email, password });
  };

  return (
    <AuthCard
      title="Sign in"
      subtitle="Pick up your training where you left off"
      footer={<>New here? <Link to={`/register${params.size ? `?${params}` : ""}`} className="text-primary underline-offset-2 hover:underline">Create an account</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Password">
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT} />
        </Field>
        {mutation.isError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">{mutation.error.message}</p>
        )}
        <button type="submit" disabled={mutation.isPending}
          className={cn(buttonVariants({ size: "md" }), "w-full")}>
          {mutation.isPending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthCard>
  );
}

export function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [chesscomUsername, setChesscomUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [params] = useSearchParams();
  const onSignedIn = useSignedIn();
  const mutation = useMutation({
    mutationFn: register,
    onSuccess: (me) => {
      // A new player has no games yet: start importing them right away, before the welcome
      // wizard's first look, so it sees the sync running (ADR 0021). If chess.com is unreachable,
      // the wizard offers "Check again".
      const self = me.players.find((p) => p.relation === "self");
      if (self && self.gameCount === 0) {
        startSync(self.username)
          .then((res) => setActiveSyncId(res.syncId))
          .catch(() => undefined)
          .finally(() => onSignedIn(me));
      } else {
        onSignedIn(me);
      }
    },
  });

  const tooLong = new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (tooLong) return;
    mutation.mutate({ email, password, chesscomUsername, displayName: displayName || undefined });
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="Train on the mistakes from your own chess.com games"
      footer={<>Already have an account? <Link to={`/login${params.size ? `?${params}` : ""}`} className="text-primary underline-offset-2 hover:underline">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Your chess.com username" hintId="reg-username-hint" hint="Your own account. You can follow other players after signing up.">
          <input type="text" required autoComplete="off" aria-describedby="reg-username-hint" pattern="[A-Za-z0-9_\-]{3,25}" value={chesscomUsername}
            onChange={(e) => setChesscomUsername(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Display name" hintId="reg-name-hint" hint="Optional. Defaults to your chess.com username.">
          <input type="text" aria-describedby="reg-name-hint" maxLength={60} autoComplete="nickname" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Password" hintId="reg-password-hint" hint={`At least ${PASSWORD_MIN_CHARS} characters. A passphrase works well.`}>
          <input type="password" aria-describedby="reg-password-hint" required minLength={PASSWORD_MIN_CHARS} autoComplete="new-password" value={password}
            onChange={(e) => setPassword(e.target.value)} aria-invalid={tooLong} className={INPUT} />
        </Field>
        {tooLong && <p role="alert" className="text-sm text-red-700 dark:text-red-400">That password is too long (at most {PASSWORD_MAX_BYTES} bytes).</p>}
        {mutation.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{mutation.error.message}</p>}
        <button type="submit" disabled={mutation.isPending || tooLong}
          className={cn(buttonVariants({ size: "md" }), "w-full")}>
          {mutation.isPending ? "Creating…" : "Create account"}
        </button>
      </form>
    </AuthCard>
  );
}
