/** "about 20 seconds" / "about a minute": answers take seconds, so count them. */
export function formatCoachEstimate(seconds: number | null): string {
  if (seconds == null) return "";
  if (seconds < 10) return "a few seconds";
  if (seconds < 60) return `about ${Math.round(seconds / 5) * 5} seconds`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "about a minute" : `about ${minutes} minutes`;
}
