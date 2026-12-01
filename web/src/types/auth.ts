import type { Player } from "@/types/players";

/** Mirrors `accounts/AuthService.kt` MeResponse. */
export interface Me {
  email: string;
  displayName: string;
  /** Your own player first, then followed players. */
  players: Player[];
  /** False until the first-login wizard is finished or skipped (ADR 0021). */
  onboarded: boolean;
}

export interface RegisterRequest {
  email: string;
  password: string;
  chesscomUsername: string;
  displayName?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** Same limits as the API (`AuthService.kt`). */
export const PASSWORD_MIN_CHARS = 10;
export const PASSWORD_MAX_BYTES = 72;
