import { describe, expect, it } from "vitest";

/*
 * Coloured text from Tailwind's palette meets 4.5:1 in both themes (WCAG 1.4.3, ADR 0042 §6).
 * Measured against the page and card colours with lib/contrast: in light mode red, orange,
 * amber, yellow, green, emerald and sky need 700 or darker, blue, slate and gray 600; in dark mode
 * each needs its dark: variant at 400 or lighter (500 for red and blue).
 */
const LIGHT_MIN: Record<string, number> = {
  red: 700, orange: 700, amber: 700, yellow: 700, green: 700, emerald: 700, sky: 700, blue: 600, slate: 600, gray: 600,
};
const DARK_MAX: Record<string, number> = {
  red: 500, orange: 500, amber: 500, yellow: 500, green: 500, emerald: 500, sky: 500, blue: 500, slate: 400, gray: 400,
};
const HUES = Object.keys(LIGHT_MIN).join("|");
const LIGHT = new RegExp(`(?<![\\w:/-])text-(${HUES})-(\\d{2,3})\\b`, "g");
const DARK = new RegExp(`dark:text-(${HUES})-(\\d{2,3})\\b`, "g");
const LIGHT_TINT = new RegExp(`(?<![\\w:/-])bg-(${HUES}|lime|teal|violet|purple|rose)-(50|100|200)\\b`, "g");
const STRING = /"[^"\n]*"|`[^`\n]*`|'[^'\n]*'/g;

const sources = import.meta.glob(["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("coloured text contrast", () => {
  it("reads the app's sources", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
  });

  it("uses dark enough shades in light mode and a light enough dark: variant", () => {
    const problems: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      for (const s of source.match(STRING) ?? []) {
        for (const [, hue, n] of s.matchAll(LIGHT)) {
          if (Number(n) < LIGHT_MIN[hue]) problems.push(`${file}: text-${hue}-${n} is too light; use ${LIGHT_MIN[hue]}`);
          if (!s.includes("dark:text-")) problems.push(`${file}: text-${hue}-${n} has no dark:text- variant`);
        }
        // A light tint (bg-green-100) stays light in dark mode unless it has a dark: background.
        for (const [m] of s.matchAll(LIGHT_TINT)) {
          if (!s.includes("dark:bg-")) problems.push(`${file}: ${m} has no dark:bg- variant`);
        }
        for (const [, hue, n] of s.matchAll(DARK)) {
          if (Number(n) > DARK_MAX[hue]) problems.push(`${file}: dark:text-${hue}-${n} is too dark; use ${DARK_MAX[hue]} or lighter`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
