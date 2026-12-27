import { describe, expect, it } from "vitest";
import {
  buildQueue,
  countNewIntroducedToday,
  queueSummary,
} from "./queue";
import type { Review, ReviewItem, ReviewKind, SrsStateValue } from "./schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const MINUTE = 60_000;
const DAY = 86_400_000;

function item(
  kind: ReviewKind,
  refId: string,
  state: SrsStateValue,
  due: number,
  createdAt: number,
  extra: Partial<ReviewItem> = {},
): ReviewItem {
  return {
    id: `${kind}:${refId}`,
    kind,
    refId,
    due,
    createdAt,
    srs: {
      stability: 1,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 1,
      reps: 1,
      lapses: 0,
      state,
    },
    ...extra,
  };
}

function review(
  kind: ReviewKind,
  refId: string,
  at: number,
  wasNew: boolean,
): Review {
  return {
    id: `review:${refId}:${at}`,
    reviewItemId: `${kind}:${refId}`,
    kind,
    refId,
    at,
    rating: 3,
    correct: null,
    wasNew,
    elapsedMs: 1000,
  };
}

describe("buildQueue", () => {
  it("puts due items first in due order, then new items", () => {
    const items = [
      item("image", "new-b", 0, NOW, 3),
      item("image", "due-late", 2, NOW - MINUTE, 1),
      item("image", "due-early", 2, NOW - 5 * MINUTE, 2),
      item("image", "new-a", 0, NOW, 4),
    ];
    const result = buildQueue({
      kind: "image",
      items,
      now: NOW,
      newIntroducedToday: 0,
      dailyNewLimit: 10,
    });
    expect(result.due.map((value) => value.refId)).toEqual([
      "due-early",
      "due-late",
    ]);
    expect(result.newCards).toHaveLength(2);
    expect(result.queue.slice(0, 2).map((value) => value.refId)).toEqual([
      "due-early",
      "due-late",
    ]);
    expect(result.dueCount).toBe(2);
    expect(result.newAvailableCount).toBe(2);
    expect(result.newRemaining).toBe(10);
  });

  it("caps new items by the remaining daily budget", () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      item("drill", `t${index}`, 0, NOW, index),
    );
    const result = buildQueue({
      kind: "drill",
      items,
      now: NOW,
      newIntroducedToday: 3,
      dailyNewLimit: 5,
    });
    expect(result.newRemaining).toBe(2);
    expect(result.newCards).toHaveLength(2);
    expect(result.newAvailableCount).toBe(5);
    expect(result.queue).toHaveLength(2);
  });

  it("excludes skipped, suspended, flagged and other-kind items", () => {
    const items = [
      item("image", "ok", 2, NOW - 1, 1),
      item("image", "paused", 2, NOW - 2, 1, { suspended: true }),
      item("image", "flagged", 2, NOW - 3, 1, { flagged: true }),
      item("image", "skipped", 2, NOW - 4, 1),
      item("drill", "other", 2, NOW - 5, 1),
    ];
    const result = buildQueue({
      kind: "image",
      items,
      now: NOW,
      newIntroducedToday: 0,
      dailyNewLimit: 10,
      skippedIds: ["image:skipped"],
    });
    expect(result.queue.map((value) => value.refId)).toEqual(["ok"]);
    expect(result.dueCount).toBe(1);
  });

  it("honours allowedRefIds and priority new items", () => {
    const items = [
      item("drill", "allowed", 0, NOW, 10),
      item("drill", "blocked", 0, NOW, 20),
      item("drill", "priority", 0, NOW, 30),
    ];
    const result = buildQueue({
      kind: "drill",
      items,
      now: NOW,
      newIntroducedToday: 0,
      dailyNewLimit: 10,
      allowedRefIds: ["allowed", "priority"],
      priorityItemIds: ["drill:priority"],
    });
    expect(result.newCards.map((value) => value.refId)).toEqual([
      "priority",
      "allowed",
    ]);
  });

  it("is deterministic for new-card ordering on the same day", () => {
    const items = Array.from({ length: 8 }, (_, index) =>
      item("case", `c${index}`, 0, NOW, index),
    );
    const options = {
      kind: "case" as const,
      items,
      now: NOW,
      newIntroducedToday: 0,
      dailyNewLimit: 20,
    };
    expect(buildQueue(options).newCards.map((v) => v.id)).toEqual(
      buildQueue(options).newCards.map((v) => v.id),
    );
  });

  it("returns an empty queue when nothing is eligible", () => {
    const result = buildQueue({
      kind: "image",
      items: [item("drill", "t", 2, NOW - 1, 1)],
      now: NOW,
      newIntroducedToday: 0,
      dailyNewLimit: 0,
    });
    expect(result.queue).toEqual([]);
    expect(result.dueCount).toBe(0);
    expect(result.newRemaining).toBe(0);
  });
});

describe("daily new counts and summaries", () => {
  it("counts only today's new reviews of the requested kind", () => {
    const reviews = [
      review("drill", "a", NOW, true),
      review("drill", "b", NOW, false),
      review("drill", "c", NOW - 2 * DAY, true),
      review("image", "d", NOW, true),
    ];
    expect(countNewIntroducedToday(reviews, "drill", NOW)).toBe(1);
    expect(countNewIntroducedToday(reviews, "image", NOW)).toBe(1);
    expect(countNewIntroducedToday(reviews, "case", NOW)).toBe(0);
  });

  it("summary reflects the same queue rules", () => {
    const items = [
      item("image", "due", 2, NOW - 1, 1),
      item("image", "new1", 0, NOW, 1),
      item("image", "new2", 0, NOW, 2),
    ];
    const summary = queueSummary(items, "image", NOW, {
      newIntroducedToday: 1,
      dailyNewLimit: 2,
    });
    expect(summary).toEqual({ dueCount: 1, newCount: 1, total: 2 });
  });
});
