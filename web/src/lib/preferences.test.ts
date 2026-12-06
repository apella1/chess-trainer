import { describe, it, expect } from "vitest";
import { DEFAULT_PREFERENCES, parsePreferences } from "@/lib/preferences";

describe("parsePreferences", () => {
  it("defaults to coordinates on and sound off", () => {
    expect(parsePreferences(null)).toEqual({ coordinates: true, sound: false, textSize: "default" });
    expect(parsePreferences("not json")).toEqual(DEFAULT_PREFERENCES);
  });

  it("keeps valid fields and ignores the rest", () => {
    expect(parsePreferences('{"sound": true, "coordinates": "yes"}')).toEqual({ coordinates: true, sound: true, textSize: "default" });
  });

  it("keeps a known text size and falls back for anything else", () => {
    expect(parsePreferences('{"textSize": "larger"}').textSize).toBe("larger");
    expect(parsePreferences('{"textSize": "huge"}').textSize).toBe("default");
  });
});
