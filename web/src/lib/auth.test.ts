import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/auth";

describe("safeNext", () => {
  it("keeps in-app paths", () => {
    expect(safeNext("/games/abc?ply=4")).toBe("/games/abc?ply=4");
  });

  it("refuses other origins and auth pages", () => {
    for (const bad of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/login", "/register?next=/x"]) {
      expect(safeNext(bad)).toBe("/sessions");
    }
  });
});
