import { describe, it, expect } from "vitest";
import { DEFAULT_PREFERENCES, parsePreferences } from "@/lib/preferences";

describe("parsePreferences", () => {
  it("defaults to coordinates on and sound off", () => {
    expect(parsePreferences(null)).toEqual({ coordinates: true, sound: false });
    expect(parsePreferences("not json")).toEqual(DEFAULT_PREFERENCES);
  });

  it("keeps valid fields and ignores the rest", () => {
    expect(parsePreferences('{"sound": true, "coordinates": "yes"}')).toEqual({ coordinates: true, sound: true });
  });
});
