import { useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import { UNAUTHORIZED_EVENT } from "@/api/http";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { ME_QUERY_KEY, useMe } from "@/hooks/usePlayer";
import { rememberSignedIn } from "@/lib/auth";
import { cn } from "@/lib/utils";

/**
 * Gate for the signed-in app (ADR 0017). Signed out → the sign-in page, which returns here after.
 * Any 401 from the API (an expired or revoked session) re-checks the account.
 */
export default function RequireAuth({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const me = useMe();

  useEffect(() => {
    const onUnauthorized = () => queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [queryClient]);

  // Keep the public pages' sign-in hint in step with what the server says. Signed out, this runs in
  // the same commit as the <Navigate> below, so /login never sees a stale hint and bounces back.
  useEffect(() => {
    if (me.isSuccess) rememberSignedIn(me.data != null);
  }, [me.isSuccess, me.data]);

  if (me.isPending) {
    return <div className="p-8 text-sm text-muted-foreground animate-pulse">Loading…</div>;
  }
  if (me.isError) {
    return (
      <div className="mx-auto max-w-md p-8 text-center text-sm">
        <p className="font-medium">Could not reach the server</p>
        <button onClick={() => me.refetch()} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3")}>
          Try again
        </button>
      </div>
    );
  }
  if (!me.data) {
    const next = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return <>{children}</>;
}
