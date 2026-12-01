import type { Onboarding } from "@/types/onboarding";

/** Onboarding progress as the API returns it; override what a test cares about. */
export function onboarding(over: Partial<Onboarding> = {}): Onboarding {
  return {
    onboarded: false,
    stage: "ANALYZING",
    username: "alice",
    syncing: false,
    games: 40,
    firstPass: { done: 3, total: 10, estimateSeconds: 25 },
    game: null,
    ...over,
  };
}
