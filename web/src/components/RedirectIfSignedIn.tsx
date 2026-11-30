import type { ReactNode } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { safeNext, useSignedInHint } from "@/lib/auth";

/**
 * The public home, sign-in, and registration pages send a browser that is signed in straight to
 * the app (S7, item 1.1), so going "home" never looks like a sign-out. It reads only the local
 * sign-in hint, never the API (AGENTS rule 15). RequireAuth then checks the session; if it has
 * expired, RequireAuth clears the hint and sends the visitor to sign in, so there is no loop.
 */
export default function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const signedIn = useSignedInHint();
  const [params] = useSearchParams();
  if (signedIn) return <Navigate to={safeNext(params.get("next"))} replace />;
  return <>{children}</>;
}
