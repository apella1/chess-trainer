import { useEffect, useLayoutEffect } from "react";
import { routeMatches } from "@/guide/match";
import { APP } from "@/lib/brand";

/**
 * Each route's document title (WCAG 2.4.2, ADR 0042 §2). A new route gets a title here;
 * pageTitles.test.ts checks every route in App.tsx has one.
 */
export const PAGE_TITLES: Record<string, string> = {
  "/": "Home",
  "/licenses": "Licenses",
  "/login": "Sign in",
  "/register": "Create an account",
  "/welcome": "Welcome",
  "/plan": "Today's plan",
  "/sessions": "Sessions",
  "/games": "Games",
  "/games/:id": "Game review",
  "/train": "Train",
  "/training": "Training ground",
  "/progress": "Progress",
  "/explorer": "Explorer",
  "/repertoire": "Repertoire",
  "/play": "Play",
  "/guide": "Guide",
  "/guide/:topicId": "Guide",
  "/training/courses/:courseId": "Course",
  "/training/themes/:themeId": "Theme practice",
  "/training/endgames/play": "Endgame play-out",
  "/training/endgames/:lessonId": "Endgame lesson",
  "/weaknesses": "Weaknesses",
  "/reports": "Weekly reports",
  "/status": "Status",
  "/players": "Players",
  "/settings": "Settings",
};

const specificity = (pattern: string) => -pattern.split("/").filter((s) => s.startsWith(":")).length;

/** "Games · Chess Trainer"; the most specific route wins, unknown paths get the app name. */
export function titleForPath(path: string, subject?: string): string {
  const match = Object.keys(PAGE_TITLES)
    .filter((p) => (p === "/" ? path.split("?")[0] === "/" : routeMatches(p, path)))
    .sort((a, b) => specificity(b) - specificity(a))[0];
  const parts = [subject, match ? PAGE_TITLES[match] : null, APP.pageTitle].filter(Boolean);
  return [...new Set(parts)].join(" · ");
}

/** Set by the layouts on every navigation; a layout effect, so a page's subject title wins. */
export function useRouteTitle(path: string): void {
  useLayoutEffect(() => {
    document.title = titleForPath(path);
  }, [path]);
}

/** A page with a subject (a guide topic, a game) adds it in front: "Openings · Guide · Chess Trainer". */
export function useSubjectTitle(path: string, subject: string | null | undefined): void {
  useEffect(() => {
    if (subject) document.title = titleForPath(path, subject);
  }, [path, subject]);
}
