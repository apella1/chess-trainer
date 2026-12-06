import { describe, expect, it } from "vitest";

/*
 * No text smaller than 12px at the default text size (ADR 0042 §10): no arbitrary pixel sizes
 * below 12 in classes, and chart labels at 12 or more. text-xs is 13px (index.css).
 */
const sources = import.meta.glob(["/src/**/*.tsx", "!/src/**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("text sizes", () => {
  it("never goes below 12px", () => {
    const problems: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      for (const [m, n] of source.matchAll(/text-\[(\d+)px\]/g)) if (Number(n) < 12) problems.push(`${file}: ${m}`);
      for (const [m, n] of source.matchAll(/fontSize:\s*(\d+)/g)) if (Number(n) < 12) problems.push(`${file}: ${m}`);
    }
    expect(Object.keys(sources).length).toBeGreaterThan(80);
    expect(problems).toEqual([]);
  });
});
