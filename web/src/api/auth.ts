import { apiFetch, ensureOk, sendJson } from "@/api/http";
import type { ChangePasswordRequest, LoginRequest, Me, RegisterRequest } from "@/types/auth";

/** The signed-in account, or null when signed out (401). */
export async function fetchMe(): Promise<Me | null> {
  const res = await apiFetch("/api/auth/me");
  if (res.status === 401) return null;
  await ensureOk(res, "Failed to load your account");
  return res.json() as Promise<Me>;
}

export const register = (request: RegisterRequest) =>
  sendJson<Me>("/api/auth/register", "POST", request, "Registration failed");

export const login = (request: LoginRequest) => sendJson<Me>("/api/auth/login", "POST", request, "Sign-in failed");

export async function logout(): Promise<void> {
  await ensureOk(await apiFetch("/api/auth/logout", { method: "POST" }), "Sign-out failed");
}

export const changePassword = (request: ChangePasswordRequest) =>
  sendJson<void>("/api/auth/password", "POST", request, "Password change failed");

