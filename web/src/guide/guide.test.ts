import { describe, expect, it } from "vitest";
import appSource from "@/App.tsx?raw";
import { routeMatches, searchTopics, topicForPath } from "@/guide/match";
import { GUIDE_TOPICS } from "@/guide/topics";
import { GUIDE_GROUPS } from "@/guide/types";
import { NAV_ITEMS } from "@/lib/navigation";

/** The routes declared in App.tsx inside the signed-in shell (after <RequireAuth>). */
function signedInRoutes(): string[] {
  const shell = appSource.slice(appSource.indexOf("<RequireAuth>"));
  return [...shell.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]);
}

// The guide explains itself; every other signed-in route needs a topic.
const GUIDE_ROUTES = ["/guide", "/guide/:topicId"];

describe("the user guide covers the app (AGENTS.md rule 16, ADR 0041)", () => {
  it("has a topic for every signed-in route", () => {
    const routes = signedInRoutes();
    expect(routes.length).toBeGreaterThan(20);
    const uncovered = routes.filter((r) => !GUIDE_ROUTES.includes(r) && !GUIDE_TOPICS.some((t) => t.routes.includes(r)));
    expect(uncovered, "add these routes to a guide topic in web/src/guide/topics.tsx").toEqual([]);
  });

  it("lists only routes that exist", () => {
    const routes = new Set(signedInRoutes());
    const unknown = GUIDE_TOPICS.flatMap((t) => t.routes.filter((r) => !routes.has(r)).map((r) => `${t.id}: ${r}`));
    expect(unknown).toEqual([]);
  });

  it("covers every sidebar section", () => {
    const missing = NAV_ITEMS.filter((n) => n.to !== "/guide" && !topicForPath(GUIDE_TOPICS, n.to)).map((n) => n.to);
    expect(missing).toEqual([]);
  });

  it("has unique ids, known groups, and feature links into the app", () => {
    const ids = GUIDE_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(GUIDE_TOPICS.every((t) => (GUIDE_GROUPS as readonly string[]).includes(t.group))).toBe(true);
    const routes = signedInRoutes();
    for (const t of GUIDE_TOPICS) {
      if (!t.open) continue;
      const path = t.open.to.split(/[?#]/)[0];
      expect(routes.some((r) => routeMatches(r, path)), `${t.id} opens ${t.open.to}`).toBe(true);
    }
  });
});

describe("guide matching and search", () => {
  it("matches a path to the most specific topic", () => {
    expect(topicForPath(GUIDE_TOPICS, "/games/abc")?.id).toBe("games");
    expect(topicForPath(GUIDE_TOPICS, "/training/endgames/play?key=x")?.id).toBe("endgames");
    expect(topicForPath(GUIDE_TOPICS, "/training/courses/london")?.id).toBe("training-ground");
    expect(topicForPath(GUIDE_TOPICS, "/nowhere")).toBeNull();
  });

  it("searches titles, summaries and keywords, every word", () => {
    expect(searchTopics(GUIDE_TOPICS, "blunder check").map((t) => t.id)).toContain("play");
    expect(searchTopics(GUIDE_TOPICS, "zzzz")).toEqual([]);
    expect(searchTopics(GUIDE_TOPICS, "  ")).toHaveLength(GUIDE_TOPICS.length);
  });
});
