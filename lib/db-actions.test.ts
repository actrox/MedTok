import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { MedTokDB } from "./db";
import {
  abandonCaseSession,
  beginCaseSession,
  completeCaseSession,
  createImageCard,
  deleteCase,
  deleteImageCard,
  ensureReviewItem,
  makeNewReviewItem,
  rateReviewItem,
  resetReviewItemProgress,
  saveCaseSession,
  setDrillTemplateEnabled,
  toggleReviewItemFlagged,
  toggleReviewItemSuspended,
  updateImageCard,
} from "./db-actions";
import { ensureDrillTemplates } from "./data/seed";
import { DRILL_TEMPLATES } from "./drills";
import type { CaseDef, ImageCard, MedImage, ReviewDetail } from "./schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const openDatabases: MedTokDB[] = [];

function createDb(): MedTokDB {
  const database = new MedTokDB(`medtok-actions-test-${randomUUID()}`);
  openDatabases.push(database);
  return database;
}

function testImage(): MedImage {
  return {
    id: "img-1",
    blob: new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }),
    mime: "image/png",
    width: 100,
    height: 100,
    source: "user",
    createdAt: NOW,
  };
}

function testCard(id = "card-1"): ImageCard {
  return {
    id,
    imageId: "img-1",
    title: "测试图卡",
    prompt: "说出标签",
    masks: [{ id: "m1", shape: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2, label: "答案" }],
    tags: ["tag"],
    difficulty: 1,
    source: "user",
    createdAt: NOW,
  };
}

function minimalCase(overrides: Partial<CaseDef> = {}): CaseDef {
  return {
    id: "test-case",
    title: "测试病例",
    specialty: "测试科",
    difficulty: 1,
    tags: ["tag"],
    estimatedMinutes: 2,
    version: 1,
    author: "测试",
    references: [],
    disclaimer: "虚构教学病例。",
    objectives: [{ id: "o1", title: "目标" }],
    startNodeId: "start",
    nodes: [
      { id: "start", type: "info", body: "病史", next: "end" },
      { id: "end", type: "ending", body: "总结" },
    ],
    maxScore: 5,
    source: "pack",
    createdAt: NOW,
    ...overrides,
  };
}

const imageDetail = (): ReviewDetail => ({
  kind: "image",
  revealedMaskIds: ["m1"],
  totalMasks: 1,
});

afterEach(async () => {
  while (openDatabases.length > 0) {
    const database = openDatabases.pop();
    if (database) await database.delete();
  }
});

describe("image cards", () => {
  it("creates image + card + review item atomically", async () => {
    const db = createDb();
    const card = testCard();
    await createImageCard(testImage(), card, NOW, db);
    expect(await db.images.count()).toBe(1);
    expect(await db.imageCards.count()).toBe(1);
    const item = await db.reviewItems.get("image:card-1");
    expect(item).toMatchObject({
      id: "image:card-1",
      kind: "image",
      refId: "card-1",
    });
    expect(item?.srs.state).toBe(0);
  });

  it("updates content without touching FSRS, and can reset progress", async () => {
    const db = createDb();
    const card = testCard();
    await createImageCard(testImage(), card, NOW, db);
    const before = (await db.reviewItems.get("image:card-1"))!;
    const updated = await updateImageCard(
      { ...card, title: "改过的标题" },
      { now: NOW + 1000 },
      db,
    );
    expect(updated.title).toBe("改过的标题");
    expect(updated.editedAt).toBe(NOW + 1000);
    expect((await db.reviewItems.get("image:card-1"))?.srs).toEqual(
      before.srs,
    );

    await db.reviewItems.put({
      ...before,
      srs: { ...before.srs, state: 2, reps: 4 },
      due: NOW + 86_400_000,
    });
    await updateImageCard(updated, { resetProgress: true, now: NOW + 5000 }, db);
    const reset = await db.reviewItems.get("image:card-1");
    expect(reset?.srs.state).toBe(0);
    expect(reset?.srs.reps).toBe(0);
    expect(reset?.due).toBeGreaterThanOrEqual(NOW + 5000);
  });

  it("rates a card, appends a review and marks wasNew only once", async () => {
    const db = createDb();
    await createImageCard(testImage(), testCard(), NOW, db);
    const first = await rateReviewItem(
      {
        itemId: "image:card-1",
        rating: 3,
        elapsedMs: 2000,
        detail: imageDetail(),
        now: NOW,
      },
      db,
    );
    expect(first.review).toMatchObject({
      kind: "image",
      refId: "card-1",
      rating: 3,
      correct: null,
      wasNew: true,
    });
    expect(first.review.detail).toEqual(imageDetail());
    expect(first.item.srs.state).not.toBe(0);
    expect(first.item.due).toBeGreaterThan(NOW);
    expect(first.item.lastShownAt).toBe(NOW);

    const second = await rateReviewItem(
      {
        itemId: "image:card-1",
        rating: 1,
        elapsedMs: 3000,
        detail: imageDetail(),
        now: NOW + 600_000,
      },
      db,
    );
    expect(second.review.wasNew).toBe(false);
    expect(await db.reviews.count()).toBe(2);
  });

  it("toggles suspension/flag and resets progress", async () => {
    const db = createDb();
    await createImageCard(testImage(), testCard(), NOW, db);
    expect((await toggleReviewItemSuspended("image:card-1", db))?.suspended).toBe(true);
    expect((await toggleReviewItemSuspended("image:card-1", db))?.suspended).toBe(false);
    expect((await toggleReviewItemFlagged("image:card-1", db))?.flagged).toBe(true);
    await db.reviewItems.put({
      ...(await db.reviewItems.get("image:card-1"))!,
      srs: { ...(await db.reviewItems.get("image:card-1"))!.srs, state: 2 },
    });
    const reset = await resetReviewItemProgress("image:card-1", NOW + 1, db);
    expect(reset?.srs.state).toBe(0);
  });

  it("deletes reviews and the image only when no card references it", async () => {
    const db = createDb();
    await createImageCard(testImage(), testCard("card-a"), NOW, db);
    await createImageCard(testImage(), testCard("card-b"), NOW, db);
    await rateReviewItem(
      {
        itemId: "image:card-a",
        rating: 3,
        elapsedMs: 1000,
        detail: imageDetail(),
        now: NOW,
      },
      db,
    );
    await deleteImageCard("card-a", db);
    expect(await db.imageCards.count()).toBe(1);
    expect(await db.images.count()).toBe(1);
    expect(await db.reviewItems.get("image:card-a")).toBeUndefined();
    expect(await db.reviews.count()).toBe(0);

    await deleteImageCard("card-b", db);
    expect(await db.imageCards.count()).toBe(0);
    expect(await db.images.count()).toBe(0);
    expect(await db.reviewItems.count()).toBe(0);
  });

  it("ensureReviewItem creates a missing item idempotently", async () => {
    const db = createDb();
    await db.imageCards.put(testCard());
    const first = await ensureReviewItem("image", "card-1", NOW, db);
    const second = await ensureReviewItem("image", "card-1", NOW + 1000, db);
    expect(first.id).toBe("image:card-1");
    expect(second.createdAt).toBe(first.createdAt);
    expect(await db.reviewItems.count()).toBe(1);
  });
});

describe("drill templates", () => {
  it("syncs enablement with the review item and creates a missing item", async () => {
    const db = createDb();
    await ensureDrillTemplates(db);
    const template = DRILL_TEMPLATES[0];
    expect(await db.reviewItems.count()).toBe(0);
    await setDrillTemplateEnabled(template.id, false, NOW, db);
    expect((await db.drillTemplates.get(template.id))?.enabled).toBe(false);
    expect(await db.reviewItems.count()).toBe(0);
    await setDrillTemplateEnabled(template.id, true, NOW + 1000, db);
    const item = await db.reviewItems.get(`drill:${template.id}`);
    expect(item).toBeDefined();
    expect(item?.suspended).toBeFalsy();
    await setDrillTemplateEnabled(template.id, false, NOW + 2000, db);
    expect((await db.reviewItems.get(`drill:${template.id}`))?.suspended).toBe(true);
    await setDrillTemplateEnabled(template.id, true, NOW + 3000, db);
    expect((await db.reviewItems.get(`drill:${template.id}`))?.suspended).toBe(false);
  });
});

describe("cases", () => {
  it("resumes an in-progress session, starts a new one on force, and abandons old ones", async () => {
    const db = createDb();
    const caseDef = minimalCase();
    const first = await beginCaseSession(caseDef, { database: db, now: NOW });
    const resumed = await beginCaseSession(caseDef, { database: db, now: NOW + 1000 });
    expect(resumed.id).toBe(first.id);
    const replay = await beginCaseSession(caseDef, {
      forceNew: true,
      database: db,
      now: NOW + 2000,
    });
    expect(replay.id).not.toBe(first.id);
    expect((await db.caseSessions.get(first.id))?.status).toBe("abandoned");
    expect(replay.status).toBe("in_progress");

    const upgraded = await beginCaseSession(
      { ...caseDef, version: 2 },
      { database: db, now: NOW + 3000 },
    );
    expect(upgraded.caseVersion).toBe(2);
    expect((await db.caseSessions.get(replay.id))?.status).toBe("abandoned");
  });

  it("abandons and completes sessions with case-level FSRS review", async () => {
    const db = createDb();
    const caseDef = minimalCase();
    const session = await beginCaseSession(caseDef, { database: db, now: NOW });
    const abandoned = await abandonCaseSession(session.id, NOW + 1000, db);
    expect(abandoned?.status).toBe("abandoned");

    const fresh = await beginCaseSession(caseDef, {
      forceNew: true,
      database: db,
      now: NOW + 2000,
    });
    const atEnd = {
      ...fresh,
      currentNodeId: "end",
      path: [...fresh.path, { nodeId: "end" }],
      score: 5,
    };
    await saveCaseSession(atEnd, db);
    const completed = await completeCaseSession(
      {
        sessionId: atEnd.id,
        rating: 3,
        elapsedMs: 5000,
        now: NOW + 7000,
      },
      db,
    );
    expect(completed.session.status).toBe("completed");
    expect(completed.session.completedAt).toBe(NOW + 7000);
    expect(completed.review).toMatchObject({
      kind: "case",
      refId: caseDef.id,
      rating: 3,
      correct: null,
      wasNew: true,
      detail: {
        kind: "case",
        sessionId: atEnd.id,
        score: 5,
        maxScore: 5,
      },
    });
    expect(completed.item.srs.state).not.toBe(0);
    await expect(
      completeCaseSession(
        { sessionId: atEnd.id, rating: 3, elapsedMs: 1, now: NOW + 8000 },
        db,
      ),
    ).rejects.toThrow(/完成/);
  });

  it("deletes a case with its sessions, review items and reviews", async () => {
    const db = createDb();
    const caseDef = minimalCase();
    await db.cases.put(caseDef);
    await ensureReviewItem("case", caseDef.id, NOW, db);
    await rateReviewItem(
      {
        itemId: `case:${caseDef.id}`,
        rating: 3,
        elapsedMs: 1000,
        detail: {
          kind: "case",
          sessionId: "s",
          score: 5,
          maxScore: 5,
        },
        now: NOW,
      },
      db,
    );
    const session = await beginCaseSession(caseDef, { database: db, now: NOW });
    await deleteCase(caseDef.id, db);
    expect(await db.cases.count()).toBe(0);
    expect(await db.caseSessions.get(session.id)).toBeUndefined();
    expect(await db.reviewItems.get(`case:${caseDef.id}`)).toBeUndefined();
    expect(await db.reviews.count()).toBe(0);
  });
});

describe("review item creation", () => {
  it("makes unique ids with the expected format", () => {
    const item = makeNewReviewItem("image", "abc", NOW);
    expect(item.id).toBe("image:abc");
    expect(item.kind).toBe("image");
    expect(item.refId).toBe("abc");
    expect(item.srs.state).toBe(0);
    expect(item.createdAt).toBe(NOW);
  });
});
