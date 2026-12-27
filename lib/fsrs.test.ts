import { describe, expect, it } from "vitest";
import {
  createNewCardSchedule,
  emptySrs,
  formatDue,
  formatInterval,
  previewIntervals,
  reviewCard,
} from "./fsrs";
import type { ReviewItem } from "./schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();

describe("FSRS wrapper", () => {
  it("creates an empty schedule", () => {
    const result = emptySrs(NOW);
    expect(result.srs.state).toBe(0);
    expect(result.srs.reps).toBe(0);
    expect(result.due).toBeGreaterThanOrEqual(NOW - 1);
    expect(createNewCardSchedule(NOW).srs.state).toBe(0);
  });

  it("previews four ratings with increasing intervals", () => {
    const item = { ...createNewCardSchedule(NOW), kind: "image", refId: "x", id: "image:x" } as ReviewItem;
    const previews = previewIntervals(item, NOW);
    expect(previews[1].due).toBeGreaterThanOrEqual(NOW);
    expect(previews[2].due).toBeGreaterThanOrEqual(previews[1].due);
    expect(previews[3].due).toBeGreaterThanOrEqual(previews[2].due);
    expect(previews[4].due).toBeGreaterThanOrEqual(previews[3].due);
    for (const rating of [1, 2, 3, 4] as const) {
      expect(previews[rating].label.length).toBeGreaterThan(0);
    }
  });

  it("updates due, state and stats after a Good review", () => {
    const initial = createNewCardSchedule(NOW);
    const result = reviewCard(initial.due, initial.srs, 3, NOW);
    expect(result.due).toBeGreaterThan(NOW);
    expect(result.srs.state).not.toBe(0);
    expect(result.srs.reps).toBe(1);
    expect(result.srs.stability).toBeGreaterThan(0);
    expect(result.srs.difficulty).toBeGreaterThan(0);
    expect(result.srs.lastReview).toBe(NOW);
  });

  it("supports Again/Easy ratings and retention changes", () => {
    const initial = createNewCardSchedule(NOW);
    for (const rating of [1, 2, 3, 4] as const) {
      const result = reviewCard(initial.due, initial.srs, rating, NOW);
      expect(result.due).toBeGreaterThanOrEqual(NOW);
      expect(result.srs.reps).toBe(1);
    }
    const first = reviewCard(initial.due, initial.srs, 3, NOW);
    const second = reviewCard(first.due, first.srs, 3, first.due + 1);
    const t3 = second.due + 1;
    const at90 = reviewCard(second.due, second.srs, 3, t3, 0.9);
    const at95 = reviewCard(second.due, second.srs, 3, t3, 0.95);
    expect(at95.due).toBeLessThan(at90.due);
  });
});

describe("interval formatting", () => {
  it("formats minute, hour, day, month and year intervals", () => {
    expect(formatInterval(-1)).toBe("—");
    expect(formatInterval(30_000)).toBe("马上");
    expect(formatInterval(90_000)).toBe("2 分钟");
    expect(formatInterval(3 * 3_600_000)).toBe("3 小时");
    expect(formatInterval(2 * 86_400_000)).toBe("2 天");
    expect(formatInterval(40 * 86_400_000)).toBe("1 个月");
    expect(formatInterval(800 * 86_400_000)).toMatch(/年$/);
  });

  it("formats due timestamps", () => {
    expect(formatDue(NOW - 1, NOW)).toBe("现在");
    expect(formatDue(NOW + 60_000, NOW)).toBe("1 分钟");
  });
});
