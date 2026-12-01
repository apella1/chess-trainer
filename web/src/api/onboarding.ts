import { apiFetch, ensureOk } from "@/api/http";
import type { Onboarding } from "@/types/onboarding";

/** The welcome wizard's progress (ADR 0021). */
export async function fetchOnboarding(): Promise<Onboarding> {
  const res = await apiFetch("/api/onboarding");
  await ensureOk(res, "Failed to load your progress");
  return res.json() as Promise<Onboarding>;
}

/** The wizard was finished or skipped. */
export async function completeOnboarding(): Promise<void> {
  await ensureOk(await apiFetch("/api/onboarding/complete", { method: "POST" }), "Could not save your progress");
}
