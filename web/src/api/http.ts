/**
 * The one place the web app talks HTTP (AGENTS rule 13). Every request sends the session cookie;
 * mutating requests echo the CSRF cookie as a header (ADR 0017: Spring Security's SPA CSRF mode).
 * A 401 means the session ended: listeners (the auth gate) send the user to sign in.
 */

const CSRF_COOKIE = "XSRF-TOKEN";
const CSRF_HEADER = "X-XSRF-TOKEN";
export const UNAUTHORIZED_EVENT = "chess-trainer-unauthorized";

/** An HTTP error with its status, so callers can tell 401/404/409 apart. */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "HttpError";
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Make sure the CSRF cookie exists before the first mutating request (login, register). */
async function ensureCsrfCookie(): Promise<string | null> {
  const existing = readCookie(CSRF_COOKIE);
  if (existing) return existing;
  await fetch("/api/auth/csrf", { credentials: "same-origin" });
  return readCookie(CSRF_COOKIE);
}

/** fetch with the session cookie and CSRF header. Does not throw on HTTP errors. */
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (!SAFE_METHODS.has(method)) {
    const token = await ensureCsrfCookie();
    if (token) headers.set(CSRF_HEADER, token);
  }
  const res = await fetch(url, { ...init, headers, credentials: "same-origin" });
  if (res.status === 401 && !url.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  return res;
}

/** The API's error body (common/ErrorHandler.kt): use its message when there is one. */
async function errorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string };
    if (body?.message) return body.message;
  } catch {
    // not JSON
  }
  return `${fallback}: ${res.status}`;
}

/** Throw an HttpError (with the API's message) unless the response is OK. */
export async function ensureOk(res: Response, fallback: string): Promise<Response> {
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res, fallback));
  return res;
}

export async function getJson<T>(url: string, fallback: string): Promise<T> {
  const res = await ensureOk(await apiFetch(url), fallback);
  return res.json() as Promise<T>;
}

export async function sendJson<T>(url: string, method: string, body: unknown, fallback: string): Promise<T> {
  const res = await ensureOk(
    await apiFetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    fallback,
  );
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Query string with the optional `player` (a linked chess.com username; default: your own). */
export function withPlayer(player: string | undefined, params: Record<string, string> = {}): URLSearchParams {
  const p = new URLSearchParams(params);
  if (player) p.set("player", player);
  return p;
}
