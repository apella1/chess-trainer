import { typeLabel } from "@/lib/mistakeTypes";
import type { Gates, Recommendation, WeaknessProgress } from "@/types/progress";

const rate = (n: number) => n.toFixed(2);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What the comparison shows, in observational words (ADR 0026 §4): never "because of practice".
 * Returns null when the type has not been practised.
 */
export function comparisonText(w: WeaknessProgress, gates: Gates): string | null {
  if (!w.baseline || !w.since) return null;
  const base = `${rate(w.baseline.ratePerHundred)} per 100 moves in the ${plural(w.baseline.games, "game")} before`;
  const since = `${rate(w.since.ratePerHundred)} in the ${plural(w.since.games, "game")} since`;
  switch (w.direction) {
    case "fewer":
      return `Fewer in your games since you started practising: ${since}, against ${base}.`;
    case "more":
      return `More in your games since you started practising: ${since}, against ${base}.`;
    case "no_clear_change":
      return `No clear change yet: ${since}, against ${base}. The difference is within what chance alone would give.`;
    case "not_enough_data":
      return `Not enough data yet. ${missing(w, gates)}`;
    default:
      return null;
  }
}

/** What is missing before a comparison can be shown, window by window. */
export function missing(w: WeaknessProgress, gates: Gates): string {
  const parts: string[] = [];
  for (const [name, win] of [["before you started", w.baseline], ["since you started", w.since]] as const) {
    if (!win || win.enough) continue;
    parts.push(`${win.games} of ${gates.minGames} games and ${win.moves} of ${gates.minMoves} of your moves ${name}`);
  }
  return parts.length > 0 ? `So far: ${parts.join("; ")}.` : "";
}

/** Share solved, as a whole percentage, or null without attempts. */
export const accuracy = (w: WeaknessProgress) =>
  w.recentAttempts > 0 ? Math.round((w.recentSolved / w.recentAttempts) * 100) : null;

export interface RecommendationView {
  title: string;
  because: string;
  to: string;
  action: string;
}

/** Title, evidence sentence, and link of a recommendation (ADR 0026 §6). */
export function describeRecommendation(r: Recommendation): RecommendationView {
  const e = r.evidence;
  const type = r.type ? typeLabel(r.type) : "";
  const recent = `${plural(e.count, `${type.toLowerCase()} mistake`)} in your last ${plural(e.windowGames, "game")}`;
  switch (r.kind) {
    case "session":
      return {
        title: `Practise ${type} from your games`,
        because:
          e.reason === "persistent"
            ? `${rate(e.sinceRate ?? 0)} per 100 moves in your ${plural(e.windowGames, "game")} since you started practising, against ${rate(e.baselineRate ?? 0)} before: no clear drop yet.`
            : `You solved ${e.solved ?? 0} of your last ${plural(e.attempts ?? 0, `${type.toLowerCase()} puzzle`)}.`,
        to: `/sessions?focus=${r.type}`,
        action: "Start a focused session",
      };
    case "theme":
      return { title: `Learn ${r.themeTitle}`, because: `${recent}.`, to: `/training/themes/${r.themeId}`, action: "Practise the theme" };
    case "course":
      return {
        title: `Study ${r.courseTitle}`,
        because: `${e.count} of your last ${plural(e.windowGames, "game")} reached this opening, and the course is not finished.`,
        to: `/training/courses/${r.courseId}`,
        action: "Open the course",
      };
    case "master_game":
      return { title: `Replay ${r.gameTitle}`, because: `${recent}; this master game shows the idea done well.`, to: `/games/${r.gameId}`, action: "Replay with the coach" };
    case "followed_position": {
      const first = e.games[0];
      return {
        title: r.followedUsername ? `See the same mistake in ${r.followedUsername}'s games` : "See the same mistake in games of players you follow",
        because: `${recent}. Players you follow made the same kind of mistake in the games below.`,
        to: first ? `/games/${first.gameId}${first.ply ? `?ply=${first.ply}` : ""}` : "/players",
        action: "Open the first one",
      };
    }
  }
}
