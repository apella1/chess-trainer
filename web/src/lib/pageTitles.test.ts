import { describe, expect, it } from "vitest";
import appSource from "@/App.tsx?raw";
import { PAGE_TITLES, titleForPath } from "@/lib/pageTitles";

describe("page titles (WCAG 2.4.2)", () => {
  it("every route in App.tsx has a title", () => {
    const routes = [...appSource.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== "*");
    expect(routes.length).toBeGreaterThan(20);
    expect(routes.filter((r) => !(r in PAGE_TITLES))).toEqual([]);
  });

  it("names the page, the subject and the app, the most specific route winning", () => {
    expect(titleForPath("/games")).toBe("Games · Chess Trainer");
    expect(titleForPath("/games/abc?ply=3")).toBe("Game review · Chess Trainer");
    expect(titleForPath("/training/endgames/play")).toBe("Endgame play-out · Chess Trainer");
    expect(titleForPath("/guide/play", "Play a practice game")).toBe("Play a practice game · Guide · Chess Trainer");
    expect(titleForPath("/")).toBe("Home · Chess Trainer");
    expect(titleForPath("/nowhere")).toBe("Chess Trainer");
  });
});
