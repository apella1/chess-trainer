// Global test setup: jest-dom matchers (toBeInTheDocument, toBeDisabled, ...), the automatic
// accessibility check (ADR 0042, AGENTS.md rule 17), and DOM cleanup.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { checkRenderedDom } from "@/test/a11y";

afterEach(async () => {
  try {
    // Whatever a test rendered must pass axe's WCAG 2.2 AA rules.
    await checkRenderedDom();
  } finally {
    cleanup();
  }
});
