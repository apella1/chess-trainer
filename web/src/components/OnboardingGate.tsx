import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useMe } from "@/hooks/usePlayer";

/**
 * The app's home sends an account that has not finished or skipped the welcome wizard to it
 * (ADR 0021). RequireAuth has already loaded the account.
 */
export default function OnboardingGate({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data && me.data.onboarded === false) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}
