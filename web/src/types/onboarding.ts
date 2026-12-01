/** Mirrors `onboarding/OnboardingDtos.kt` (ADR 0021). */
export type OnboardingStage = "SYNCING" | "ANALYZING" | "READY" | "NO_GAMES" | "NO_MISTAKES";

export interface FirstPass {
  /** First-pass analyses finished (done or failed). */
  done: number;
  total: number;
  /** Seconds until the last one finishes; null when none is left. */
  estimateSeconds: number | null;
}

/** The analyzed game whose worst mistake loses the most. */
export interface InstructiveGame {
  id: string;
  opponent: string | null;
  playedAt: string | null;
  /** Ply of the worst mistake. */
  ply: number;
  hasPuzzle: boolean;
}

export interface Onboarding {
  onboarded: boolean;
  stage: OnboardingStage;
  username: string;
  syncing: boolean;
  games: number;
  firstPass: FirstPass;
  game: InstructiveGame | null;
}
