import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MedTokDB } from "../db";
import { clearAllData } from "./clear";
import { ensureBoot, seedStarter } from "./seed";
import {
  DEFAULT_SETTINGS,
  LAST_TAB_KV_KEY,
  SEED_MARKER_KV_KEY,
  SEED_VERSION,
  SETTINGS_KV_KEY,
} from "../schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const openDatabases: MedTokDB[] = [];

function createDb(): MedTokDB {
  const database = new MedTokDB(`medtok-seed-test-${randomUUID()}`);
  openDatabases.push(database);
  return database;
}

function starterFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    const file = url.split("/").pop() ?? "";
    const buffer = readFileSync(
      resolve(process.cwd(), "public", "data", "starter", file),
    );
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  }) as typeof fetch;
}

afterEach(async () => {
  while (openDatabases.length > 0) {
    const database = openDatabases.pop();
    if (database) await database.delete();
  }
});

describe("seedStarter", () => {
  it("imports images, cards, the starter case and all drill review items", async () => {
    const db = createDb();
    const result = await seedStarter({
      database: db,
      fetchImpl: starterFetch(),
      now: NOW,
    });
    expect(result).toMatchObject({
      imagesAdded: 3,
      cardsAdded: 3,
      casesAdded: 1,
      drillItemsAdded: 8,
      reviewItemsAdded: 12,
      failed: [],
    });

    const images = await db.images.toArray();
    const cards = await db.imageCards.toArray();
    const cases = await db.cases.toArray();
    const templates = await db.drillTemplates.toArray();
    const items = await db.reviewItems.toArray();
    expect(images).toHaveLength(3);
    expect(images.every((image) => image.blob.size > 1000)).toBe(true);
    expect(images.every((image) => image.mime === "image/png")).toBe(true);
    expect(images.every((image) => image.license === "CC BY 4.0")).toBe(true);
    expect(images.every((image) => image.attribution)).toBe(true);
    expect(cards).toHaveLength(3);
    expect(cards.every((card) => card.masks.length >= 3)).toBe(true);
    expect(cards.every((card) => card.source === "starter")).toBe(true);
    expect(cases).toHaveLength(1);
    expect(cases[0].source).toBe("starter");
    expect(cases[0].reviewedBy).toBeUndefined();
    expect(templates).toHaveLength(8);
    expect(items).toHaveLength(12);
    expect(items.filter((item) => item.kind === "image")).toHaveLength(3);
    expect(items.filter((item) => item.kind === "drill")).toHaveLength(8);
    expect(items.filter((item) => item.kind === "case")).toHaveLength(1);
    expect(items.every((item) => item.srs.state === 0)).toBe(true);
    expect(items.filter((item) => item.kind === "drill").every((item) => !item.suspended)).toBe(true);
  });

  it("is idempotent and preserves existing FSRS state", async () => {
    const db = createDb();
    await seedStarter({ database: db, fetchImpl: starterFetch(), now: NOW });
    const first = (await db.reviewItems.where("kind").equals("image").first())!;
    await db.reviewItems.put({
      ...first,
      srs: { ...first.srs, state: 2, reps: 3, stability: 5 },
      due: NOW + 86_400_000,
    });

    const second = await seedStarter({
      database: db,
      fetchImpl: starterFetch(),
      now: NOW + 1000,
    });
    expect(second.imagesAdded).toBe(0);
    expect(second.cardsAdded).toBe(0);
    expect(second.casesAdded).toBe(0);
    expect(second.drillItemsAdded).toBe(0);
    expect(second.reviewItemsAdded).toBe(0);
    expect(second.failed).toEqual([]);
    expect(await db.images.count()).toBe(3);
    expect(await db.imageCards.count()).toBe(3);
    expect(await db.cases.count()).toBe(1);
    expect(await db.reviewItems.count()).toBe(12);

    const preserved = await db.reviewItems.get(first.id);
    expect(preserved?.srs.state).toBe(2);
    expect(preserved?.srs.reps).toBe(3);
    expect(preserved?.due).toBe(NOW + 86_400_000);
  });

  it("records fetch failures without writing a broken card", async () => {
    const db = createDb();
    const failing = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    const result = await seedStarter({
      database: db,
      fetchImpl: failing,
      now: NOW,
    });
    expect(result.failed.length).toBe(3);
    expect(result.imagesAdded).toBe(0);
    expect(result.cardsAdded).toBe(0);
    // The case and drill items do not depend on images.
    expect(result.casesAdded).toBe(1);
    expect(result.drillItemsAdded).toBe(8);
    expect(await db.images.count()).toBe(0);
    expect(await db.imageCards.count()).toBe(0);
  });
});

describe("ensureBoot", () => {
  it("registers templates, writes defaults, seeds once and marks the seed", async () => {
    const db = createDb();
    const boot = await ensureBoot({
      database: db,
      fetchImpl: starterFetch(),
      now: NOW,
    });
    expect(boot.templates.added).toBe(8);
    expect(boot.starter?.failed).toEqual([]);
    expect(boot.starter?.cardsAdded).toBe(3);
    expect(boot.settings).toEqual(DEFAULT_SETTINGS);
    expect((await db.kv.get(SETTINGS_KV_KEY))?.value).toEqual(DEFAULT_SETTINGS);
    expect((await db.kv.get(SEED_MARKER_KV_KEY))?.value).toBe(SEED_VERSION);

    const second = await ensureBoot({
      database: db,
      fetchImpl: starterFetch(),
      now: NOW + 1000,
    });
    expect(second.templates.added).toBe(0);
    expect(second.starter).toBeNull();
    expect(await db.imageCards.count()).toBe(3);
    expect(await db.reviewItems.count()).toBe(12);
  });

  it("does not overwrite stored settings", async () => {
    const db = createDb();
    const custom = {
      ...DEFAULT_SETTINGS,
      dailyNew: { image: 3, drill: 2, case: 0 },
      onboardingDone: true,
      showIntervals: false,
    };
    await db.kv.put({ key: SETTINGS_KV_KEY, value: custom });
    const boot = await ensureBoot({
      database: db,
      fetchImpl: starterFetch(),
      now: NOW,
    });
    expect(boot.settings).toEqual(custom);
    expect((await db.kv.get(SETTINGS_KV_KEY))?.value).toEqual(custom);
  });

  it("retries seeding on the next boot after an image load failure", async () => {
    const db = createDb();
    const failing = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    const first = await ensureBoot({ database: db, fetchImpl: failing, now: NOW });
    expect(first.starter?.failed.length).toBe(3);
    expect(await db.kv.get(SEED_MARKER_KV_KEY)).toBeUndefined();

    const second = await ensureBoot({
      database: db,
      fetchImpl: starterFetch(),
      now: NOW + 1000,
    });
    expect(second.starter?.failed).toEqual([]);
    expect(second.starter?.cardsAdded).toBe(3);
    expect((await db.kv.get(SEED_MARKER_KV_KEY))?.value).toBe(SEED_VERSION);
    expect(await db.imageCards.count()).toBe(3);
  });
});

describe("clearAllData", () => {
  it("removes local content but keeps templates, defaults and the seed marker", async () => {
    const db = createDb();
    await ensureBoot({ database: db, fetchImpl: starterFetch(), now: NOW });
    await db.kv.put({ key: LAST_TAB_KV_KEY, value: "case" });
    await clearAllData(db);

    expect(await db.images.count()).toBe(0);
    expect(await db.imageCards.count()).toBe(0);
    expect(await db.cases.count()).toBe(0);
    expect(await db.reviewItems.count()).toBe(0);
    expect(await db.reviews.count()).toBe(0);
    expect(await db.caseSessions.count()).toBe(0);
    expect(await db.drillTemplates.count()).toBe(8);
    expect((await db.kv.get(SETTINGS_KV_KEY))?.value).toEqual({
      ...DEFAULT_SETTINGS,
      onboardingDone: true,
    });
    expect((await db.kv.get(SEED_MARKER_KV_KEY))?.value).toBe(SEED_VERSION);
    expect((await db.kv.get(LAST_TAB_KV_KEY))?.value).toBe("image");
  });
});
