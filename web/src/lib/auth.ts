/** Where to go after signing in: only same-app paths, never another origin (open redirect). */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/sessions";
  if (next.startsWith("/login") || next.startsWith("/register")) return "/sessions";
  return next;
}
