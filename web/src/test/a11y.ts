import axe from "axe-core";
import { expect } from "vitest";

/**
 * WCAG 2.2 A and AA checks with axe-core (ADR 0042). Colour contrast is off: jsdom does not
 * compute rendered colours, and the theme's contrast is tested from its tokens (lib/contrast).
 */
const OPTIONS: axe.RunOptions = {
  runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  rules: { "color-contrast": { enabled: false } },
};

/** The violations in [root], one line each: rule, what to fix, and where. */
export async function a11yViolations(root: Element = document.body): Promise<string[]> {
  const results = await axe.run(root, OPTIONS);
  return results.violations.map(
    (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`,
  );
}

export async function expectAccessible(root: Element = document.body): Promise<void> {
  expect(await a11yViolations(root), "accessibility violations (WCAG 2.2 AA, ADR 0042)").toEqual([]);
}

let skipReason: string | null = null;

/** Skips the automatic check after this test; say why (for example, a deliberately partial mock). */
export function skipA11yCheck(reason: string): void {
  skipReason = reason;
}

/** Run by the global afterEach: checks whatever the test left rendered. */
export async function checkRenderedDom(): Promise<void> {
  const skip = skipReason;
  skipReason = null;
  if (skip !== null || document.body.childElementCount === 0) return;
  await expectAccessible(document.body);
}
