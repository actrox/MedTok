import { describe, expect, it } from "vitest";
import { computeStats } from "./stats";
import type {
  CaseDef,
  DrillTemplate,
  ImageCard,
  Review,
  ReviewItem,
  Settings,
  SrsStateValue,
} from "./schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const HOUR = 3_600_000;
const DAY = 86_400_000;

function item(
  kind: ReviewItem["kind"],
  refId: string,
  state: SrsStateValue,
  due: number,
): ReviewItem {
  return {
    id: `${kind}:${refId}`,
    kind,
    refId,
    due,
    createdAt: NOW - 10 * DAY,
    srs: {
      stability: 3,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 2,
      reps: 2,
      lapses: 0,
      state,
      lastReview: NOW - DAY,
    },
  };
}

const card1: ImageCard = {
  id: "card1",
  imageId: "img1",
  title: "新图卡",
  prompt: "?",
  masks: [{ id: "m", shape: "rect", x: 0.1, y: 0.1, w: 0.1, h: 0.1, label: "A" }],
  tags: ["new-tag"],
  difficulty: 1,
  source: "user",
  createdAt: NOW,
};
const card2: ImageCard = {
  ...card1,
  id: "card2",
  imageId: "img2",
  title: "到期图卡",
  tags: ["anatomy"],
};
const template: DrillTemplate = {
  id: "t1",
  title: "ABG",
  category: "abg",
  generatorId: "t1.v1",
  generatorVersion: 1,
  level: 2,
  tags: ["abg", "acid-base"],
  references: ["ref"],
  version: 1,
  enabled: true,
};
const caseDef: CaseDef = {
  id: "c1",
  title: "肺炎",
  specialty: "呼吸内科",
  difficulty: 2,
  tags: ["pneumonia"],
  estimatedMinutes: 8,
  version: 1,
  author: "作者",
  references: [],
  disclaimer: "虚构病例",
  objectives: [{ id: "o1", title: "目标" }],
  startNodeId: "start",
  nodes: [
    { id: "start", type: "info", body: "b", next: "end" },
    { id: "end", type: "ending", body: "e" },
  ],
  maxScore: 15,
  source: "starter",
  createdAt: NOW - DAY,
};

const settings: Settings = {
  dailyNew: { image: 1, drill: 1, case: 1 },
  defaultTab: "image",
  imageMaxEdge: 2048,
  imageQuality: 0.85,
  fsrsRetention: 0.9,
  onboardingDone: true,
  showIntervals: true,
};

function review(
  kind: Review["kind"],
  refId: string,
  overrides: Partial<Review> = {},
): Review {
  return {
    id: `${kind}:${refId}:${overrides.at ?? NOW}`,
    reviewItemId: `${kind}:${refId}`,
    kind,
    refId,
    at: NOW - HOUR,
    rating: 3,
    correct: null,
    wasNew: false,
    elapsedMs: 3000,
    ...overrides,
  };
}

describe("computeStats", () => {
  const reviewItems = [
    item("image", "card1", 0, NOW),
    item("image", "card2", 2, NOW - HOUR),
    item("drill", "t1", 2, NOW + 2 * DAY),
    item("case", "c1", 1, NOW + DAY),
  ];
  const reviews = [
    review("image", "card2", { at: NOW - HOUR, rating: 3 }),
    review("drill", "t1", {
      at: NOW - 2 * HOUR,
      rating: 1,
      correct: false,
    }),
    review("drill", "t1", {
      at: NOW - DAY,
      rating: 4,
      correct: true,
    }),
    review("case", "c1", {
      at: NOW - 30 * 60_000,
      rating: 3,
      wasNew: true,
      detail: { kind: "case", sessionId: "s1", score: 10, maxScore: 15 },
    }),
  ];

  const stats = computeStats({
    reviewItems,
    reviews,
    imageCards: [card1, card2],
    drillTemplates: [template],
    cases: [caseDef],
    settings,
    now: NOW,
  });

  it("computes today's plan and review counts", () => {
    expect(stats.today.reviewed).toBe(3);
    expect(stats.today.reviewedByKind).toEqual({ image: 1, drill: 1, case: 1 });
    expect(stats.today.due).toBe(1);
    expect(stats.today.newAvailable).toBe(1);
    expect(stats.today.newIntroduced).toBe(1);
    expect(stats.today.planned).toBe(2);
    expect(stats.today.streak).toBe(2);
  });

  it("computes recall, accuracy and case averages", () => {
    expect(stats.today.recallRate).toBeCloseTo(0.75, 5);
    expect(stats.today.drillAccuracy).toBeCloseTo(0.5, 5);
    expect(stats.today.imageRecallRate).toBe(1);
    expect(stats.today.caseAverage).toBeCloseTo(10 / 15, 5);
  });

  it("reports per-kind details", () => {
    const byKind = Object.fromEntries(stats.byKind.map((entry) => [entry.kind, entry]));
    expect(byKind.image.due).toBe(1);
    expect(byKind.image.newAvailable).toBe(1);
    expect(byKind.image.planned).toBe(2);
    expect(byKind.image.reviewedToday).toBe(1);
    expect(byKind.drill.planned).toBe(0);
    expect(byKind.drill.recallRate).toBeCloseTo(0.5, 5);
    expect(byKind.case.planned).toBe(0);
    expect(byKind.case.newIntroducedToday).toBe(1);
  });

  it("builds a 7-day forecast including overdue items today", () => {
    expect(stats.forecast).toHaveLength(7);
    expect(stats.forecast[0].label).toBe("今天");
    expect(stats.forecast[0].count).toBe(1);
    expect(stats.forecast[1].count).toBe(1);
    expect(stats.forecast[2].count).toBe(1);
    expect(stats.forecast[3].count).toBe(0);
  });

  it("finds weak tags and specialty scores", () => {
    const acidBase = stats.tagWeakness.find((entry) => entry.label === "acid-base");
    expect(acidBase).toEqual({
      label: "acid-base",
      reviews: 2,
      weak: 1,
      weakRate: 0.5,
    });
    const abg = stats.tagWeakness.find((entry) => entry.label === "abg");
    expect(abg?.weak).toBe(1);
    expect(stats.tagWeakness.some((entry) => entry.label === "anatomy")).toBe(false);
    expect(stats.specialtyWeakness[0].specialty).toBe("呼吸内科");
    expect(stats.specialtyWeakness[0].sessions).toBe(1);
    expect(stats.specialtyWeakness[0].averageScore).toBeCloseTo(10 / 15, 5);
  });

  it("reports local totals", () => {
    expect(stats.totals).toEqual({
      reviews: 4,
      imageCards: 2,
      enabledDrills: 1,
      cases: 1,
      suspended: 0,
      flagged: 0,
    });
  });

  it("excludes suspended/flagged items from the plan and handles empty data", () => {
    const suspended = [
      { ...reviewItems[0], suspended: true },
      { ...reviewItems[1], flagged: true },
    ];
    const empty = computeStats({
      reviewItems: suspended,
      reviews: [],
      imageCards: [card1, card2],
      drillTemplates: [template],
      cases: [],
      settings,
      now: NOW,
    });
    expect(empty.today.planned).toBe(0);
    expect(empty.today.reviewed).toBe(0);
    expect(empty.today.recallRate).toBeNull();
    expect(empty.today.drillAccuracy).toBeNull();
    expect(empty.today.caseAverage).toBeNull();
    expect(empty.today.streak).toBe(0);
    expect(empty.forecast.every((day) => day.count === 0)).toBe(true);
    expect(empty.tagWeakness).toEqual([]);
    expect(empty.specialtyWeakness).toEqual([]);
  });
});
