import type { GuideTopic } from "@/guide/types";

/** True when [path] fits the route [pattern] (`/games/:id`); query strings are ignored. */
export function routeMatches(pattern: string, path: string): boolean {
  const p = pattern.split("/").filter(Boolean);
  const s = path.split("?")[0].split("/").filter(Boolean);
  return p.length === s.length && p.every((seg, i) => seg.startsWith(":") || seg === s[i]);
}

/** Fewer parameters is more specific: `/training/endgames/play` beats `/training/endgames/:lessonId`. */
const specificity = (pattern: string) => -pattern.split("/").filter((seg) => seg.startsWith(":")).length;

/** The topic that explains [path], the most specific route winning; null when none does. */
export function topicForPath(topics: GuideTopic[], path: string): GuideTopic | null {
  let best: { topic: GuideTopic; score: number } | null = null;
  for (const topic of topics) {
    for (const route of topic.routes) {
      if (routeMatches(route, path) && (best === null || specificity(route) > best.score)) {
        best = { topic, score: specificity(route) };
      }
    }
  }
  return best?.topic ?? null;
}

/** Topics whose title, summary or keywords contain every word of [query]. */
export function searchTopics(topics: GuideTopic[], query: string): GuideTopic[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return topics;
  return topics.filter((t) => {
    const text = [t.title, t.summary, ...t.keywords].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
