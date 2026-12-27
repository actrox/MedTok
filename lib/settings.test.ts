import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "./schema";
import { isValidTab, normalizeSettings } from "./settings";

describe("normalizeSettings", () => {
  it("returns defaults for missing or non-object values", () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("bad")).toEqual(DEFAULT_SETTINGS);
  });

  it("merges partial settings", () => {
    const result = normalizeSettings({
      dailyNew: { image: 5 },
      defaultTab: "case",
    });
    expect(result.dailyNew).toEqual({ image: 5, drill: 8, case: 1 });
    expect(result.defaultTab).toBe("case");
  });

  it("clamps invalid numeric values and falls back on bad enums", () => {
    const result = normalizeSettings({
      dailyNew: { image: -3, drill: 99, case: "x" },
      defaultTab: "nope",
      imageMaxEdge: 99999,
      imageQuality: 5,
      fsrsRetention: 0.1,
      onboardingDone: true,
      showIntervals: false,
    } satisfies Record<string, unknown>);
    expect(result.dailyNew).toEqual({ image: 0, drill: 50, case: 1 });
    expect(result.defaultTab).toBe("image");
    expect(result.imageMaxEdge).toBe(4096);
    expect(result.imageQuality).toBe(0.95);
    expect(result.fsrsRetention).toBe(0.8);
    expect(result.onboardingDone).toBe(true);
    expect(result.showIntervals).toBe(false);
  });

  it("strips unknown keys so accidental secrets never persist", () => {
    const result = normalizeSettings({
      ...DEFAULT_SETTINGS,
      apiKey: "secret",
      nested: { x: 1 },
    });
    expect((result as unknown as Record<string, unknown>).apiKey).toBeUndefined();
    expect((result as unknown as Record<string, unknown>).nested).toBeUndefined();
    expect(Object.keys(result).sort()).toEqual(
      Object.keys(DEFAULT_SETTINGS).sort(),
    );
  });

  it("validates tab names", () => {
    expect(isValidTab("image")).toBe(true);
    expect(isValidTab("drill")).toBe(true);
    expect(isValidTab("case")).toBe(true);
    expect(isValidTab("other")).toBe(false);
  });

  it("keeps a valid complete settings object", () => {
    const custom: Settings = {
      ...DEFAULT_SETTINGS,
      dailyNew: { image: 12, drill: 4, case: 2 },
      defaultTab: "drill",
      showIntervals: false,
    };
    expect(normalizeSettings(custom)).toEqual(custom);
  });
});
