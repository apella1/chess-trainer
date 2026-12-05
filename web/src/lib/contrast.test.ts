import { describe, expect, it } from "vitest";
import css from "@/index.css?raw";
import { contrast, over, parseOklch, themeTokens } from "@/lib/contrast";

/*
 * The theme meets WCAG 2.2 AA contrast (ADR 0042 §6): text 4.5:1 (1.4.3), focus indicators and
 * control boundaries 3:1 (1.4.11). A new token pair used for text is added here (AGENTS rule 17).
 */

// [text, background, opacity of the text]: every way the app sets text on a theme colour.
const TEXT: [string, string, number?][] = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["primary", "background"],
  ["primary", "card"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["accent-foreground", "accent"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-foreground", "sidebar", 0.75],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ["sidebar-primary-foreground", "sidebar-primary"],
];

// Focus rings (a solid 2px outline in the ring colour) and the sidebar's icon-only controls.
const NON_TEXT: [string, string, number?][] = [
  ["ring", "background"],
  ["ring", "card"],
  ["sidebar-ring", "sidebar"],
  ["sidebar-foreground", "sidebar", 0.7],
  ["input", "background"],
  ["input", "card"],
];

for (const theme of [":root", ".dark"] as const) {
  describe(`${theme === ":root" ? "light" : "dark"} theme contrast`, () => {
    const tokens = themeTokens(css, theme);
    const solid = (name: string) => {
      const value = tokens[name];
      if (!value) throw new Error(`no --${name} in ${theme}`);
      // Translucent tokens sit on the page background.
      return over(parseOklch(value), parseOklch(tokens.background));
    };
    const ratio = (fg: string, bg: string, opacity = 1) => contrast(over(parseOklch(tokens[fg]), solid(bg), opacity), solid(bg));

    it.each(TEXT)("text %s on %s reaches 4.5:1", (fg, bg, opacity) => {
      expect(ratio(fg, bg, opacity).toFixed(2)).toSatisfy((r: string) => Number(r) >= 4.5);
    });

    it.each(NON_TEXT)("%s on %s reaches 3:1", (fg, bg, opacity) => {
      expect(ratio(fg, bg, opacity).toFixed(2)).toSatisfy((r: string) => Number(r) >= 3);
    });
  });
}

describe("contrast maths", () => {
  it("matches known values", () => {
    const white = parseOklch("oklch(1 0 0)");
    const black = parseOklch("oklch(0 0 0)");
    expect(contrast(white, black)).toBeCloseTo(21, 1);
    expect(contrast(white, white)).toBe(1);
    expect(over(parseOklch("oklch(0 0 0 / 50%)"), white)[0]).toBeCloseTo(0.5, 5);
  });
});
