import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import { MedTokDB } from "../db";
import { beginCaseSession, rateReviewItem } from "../db-actions";
import { ensureBoot } from "./seed";
import {
  BackupError,
  exportBackup,
  importBackup,
  parseBackupFile,
  type ParsedBackup,
} from "./backup";
import {
  DEFAULT_SETTINGS,
  SEED_MARKER_KV_KEY,
  SEED_VERSION,
  SETTINGS_KV_KEY,
} from "../schema";
import { STARTER_CASES } from "../starter/content";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const openDatabases: MedTokDB[] = [];

function createDb(): MedTokDB {
  const database = new MedTokDB(`medtok-backup-test-${randomUUID()}`);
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

async function seededDb(): Promise<MedTokDB> {
  const db = createDb();
  const boot = await ensureBoot({
    database: db,
    fetchImpl: starterFetch(),
    now: NOW,
  });
  expect(boot.starter?.failed).toEqual([]);
  return db;
}

async function parseExported(db: MedTokDB): Promise<{
  exported: Awaited<ReturnType<typeof exportBackup>>;
  parsed: ParsedBackup;
}> {
  const exported = await exportBackup(db, NOW);
  const parsed = await parseBackupFile(await exported.blob.arrayBuffer());
  return { exported, parsed };
}

afterEach(async () => {
  while (openDatabases.length > 0) {
    const database = openDatabases.pop();
    if (database) await database.delete();
  }
});

describe("exportBackup + parseBackupFile", () => {
  it("creates a valid manifest, data and image entries", async () => {
    const db = await seededDb();
    const { exported, parsed } = await parseExported(db);

    expect(exported.filename).toMatch(/^medtok-backup-\d{4}-\d{2}-\d{2}\.zip$/);
    expect(exported.imageCount).toBe(3);
    expect(exported.manifest).toMatchObject({
      app: "MedTok",
      schemaVersion: 1,
      exportedAt: new Date(NOW).toISOString(),
    });
    expect(parsed.manifest.app).toBe("MedTok");
    expect(parsed.data.images).toHaveLength(3);
    expect(parsed.data.imageCards).toHaveLength(3);
    expect(parsed.data.cases).toHaveLength(1);
    expect(parsed.data.drillTemplates).toHaveLength(8);
    expect(parsed.data.reviewItems).toHaveLength(12);
    expect(parsed.data.settings).toEqual(DEFAULT_SETTINGS);
    expect(parsed.images.size).toBe(3);
    expect(parsed.missingImages).toEqual([]);
    for (const blob of parsed.images.values()) {
      expect(blob.size).toBeGreaterThan(1000);
      expect(blob.type).toBe("image/png");
    }
  });

  it("rejects invalid archives, manifests and data", async () => {
    await expect(parseBackupFile(new Uint8Array([1, 2, 3]))).rejects.toBeInstanceOf(
      BackupError,
    );

    const wrongApp = new JSZip();
    wrongApp.file(
      "manifest.json",
      JSON.stringify({
        app: "Other",
        schemaVersion: 1,
        exportedAt: new Date(NOW).toISOString(),
      }),
    );
    wrongApp.file("data.json", "{}");
    await expect(
      parseBackupFile(await wrongApp.generateAsync({ type: "uint8array" })),
    ).rejects.toThrow(/MedTok/);

    const futureVersion = new JSZip();
    futureVersion.file(
      "manifest.json",
      JSON.stringify({ app: "MedTok", schemaVersion: 99, exportedAt: "x" }),
    );
    futureVersion.file("data.json", "{}");
    await expect(
      parseBackupFile(await futureVersion.generateAsync({ type: "uint8array" })),
    ).rejects.toThrow(/schemaVersion/);

    const missingData = new JSZip();
    missingData.file(
      "manifest.json",
      JSON.stringify({
        app: "MedTok",
        schemaVersion: 1,
        exportedAt: new Date(NOW).toISOString(),
      }),
    );
    await expect(
      parseBackupFile(await missingData.generateAsync({ type: "uint8array" })),
    ).rejects.toThrow(/data\.json/);

    const badData = new JSZip();
    badData.file(
      "manifest.json",
      JSON.stringify({
        app: "MedTok",
        schemaVersion: 1,
        exportedAt: new Date(NOW).toISOString(),
      }),
    );
    badData.file("data.json", JSON.stringify({ images: "nope" }));
    await expect(
      parseBackupFile(await badData.generateAsync({ type: "uint8array" })),
    ).rejects.toThrow(BackupError);
  });

  it("records missing image files without failing the parse", async () => {
    const db = await seededDb();
    const { exported, parsed } = await parseExported(db);
    const zip = await JSZip.loadAsync(await exported.blob.arrayBuffer());
    const imageFiles = Object.keys(zip.files).filter(
      (name) => name.startsWith("images/") && !zip.files[name].dir,
    );
    expect(imageFiles).toHaveLength(3);
    zip.remove(imageFiles[0]);
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const reparsed = await parseBackupFile(bytes);
    expect(reparsed.missingImages).toHaveLength(1);
    expect(reparsed.images.size).toBe(2);
    expect(parsed.missingImages).toEqual([]);
  });
});

describe("importBackup", () => {
  it("restores data with replace, including progress, sessions and settings", async () => {
    const source = await seededDb();
    const drillItem = (
      await source.reviewItems.where("kind").equals("drill").first()
    )!;
    await rateReviewItem(
      {
        itemId: drillItem.id,
        rating: 3,
        correct: true,
        elapsedMs: 1234,
        detail: {
          kind: "drill",
          templateId: drillItem.refId,
          seed: "s",
          generatorVersion: 1,
          prompt: "p",
          fields: [{ label: "pH", value: "7.4" }],
          question: "q",
          options: ["a", "b", "c", "d"],
          selectedIndex: 0,
          answerIndex: 0,
          explanation: "e",
        },
        now: NOW,
      },
      source,
    );
    await beginCaseSession(STARTER_CASES[0], { database: source, now: NOW });

    const { parsed } = await parseExported(source);
    const target = createDb();
    await target.kv.put({
      key: SETTINGS_KV_KEY,
      value: { ...DEFAULT_SETTINGS, onboardingDone: true, showIntervals: false },
    });
    const result = await importBackup(parsed, {
      mode: "replace",
      database: target,
      now: NOW + 5000,
    });

    expect(result).toMatchObject({
      mode: "replace",
      imagesAdded: 3,
      cardsAdded: 3,
      casesAdded: 1,
      templatesAdded: 8,
      reviewItemsAdded: 12,
      reviewsAdded: 1,
      sessionsAdded: 1,
      invalidCards: 0,
      invalidCases: 0,
      invalidReviewItems: 0,
      invalidReviews: 0,
      invalidSessions: 0,
      settingsImported: true,
    });
    expect(result.missingImages).toEqual([]);
    expect(await target.images.count()).toBe(3);
    expect(await target.imageCards.count()).toBe(3);
    expect(await target.cases.count()).toBe(1);
    expect(await target.reviewItems.count()).toBe(12);
    expect(await target.reviews.count()).toBe(1);
    expect(await target.caseSessions.count()).toBe(1);
    expect(
      (await target.kv.get(SETTINGS_KV_KEY))?.value,
    ).toEqual(DEFAULT_SETTINGS);
    expect((await target.kv.get(SEED_MARKER_KV_KEY))?.value).toBe(SEED_VERSION);

    const restoredItem = await target.reviewItems.get(drillItem.id);
    const originalItem = await source.reviewItems.get(drillItem.id);
    expect(restoredItem?.srs).toEqual(originalItem?.srs);
    expect(restoredItem?.due).toBe(originalItem?.due);
  });

  it("merges without duplicating and keeps local content", async () => {
    const source = await seededDb();
    const { parsed } = await parseExported(source);
    const target = createDb();
    await importBackup(parsed, { mode: "replace", database: target, now: NOW });

    // A user-created local card that is not part of the backup.
    const originalCards = await target.imageCards.count();
    await target.images.put({
      id: "user-image",
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
      mime: "image/png",
      width: 10,
      height: 10,
      source: "user",
      createdAt: NOW,
    });
    await target.imageCards.put({
      id: "user-card",
      imageId: "user-image",
      title: "本机自建卡",
      prompt: "?",
      masks: [{ id: "m", shape: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2, label: "A" }],
      tags: [],
      difficulty: 1,
      source: "user",
      createdAt: NOW,
    });
    const merge = await importBackup(parsed, {
      mode: "merge",
      database: target,
      now: NOW + 1000,
    });
    expect(merge.imagesAdded).toBe(0);
    expect(merge.cardsAdded).toBe(0);
    expect(merge.casesAdded).toBe(0);
    expect(merge.templatesAdded).toBe(0);
    expect(merge.reviewItemsAdded).toBe(0);
    expect(merge.imagesSkipped).toBe(3);
    expect(merge.cardsSkipped).toBe(3);
    expect(merge.reviewItemsSkipped).toBe(12);
    expect(await target.imageCards.count()).toBeGreaterThan(originalCards);
    expect(await target.imageCards.get("user-card")).toBeDefined();
    // Review items are rebuilt for the local card.
    expect(await target.reviewItems.get("image:user-card")).toBeDefined();
  });

  it("skips invalid cards and review items when an image is missing", async () => {
    const source = await seededDb();
    const { exported, parsed } = await parseExported(source);
    const removedImageId = parsed.data.images[0].id;
    const zip = await JSZip.loadAsync(await exported.blob.arrayBuffer());
    const imageFile = Object.keys(zip.files).find((name) =>
      name.startsWith(`images/${removedImageId}.`),
    );
    zip.remove(imageFile!);
    const altered = await parseBackupFile(
      await zip.generateAsync({ type: "uint8array" }),
    );
    expect(altered.missingImages).toEqual([removedImageId]);

    const target = createDb();
    const result = await importBackup(altered, {
      mode: "replace",
      database: target,
      now: NOW,
    });
    expect(result.invalidCards).toBe(1);
    expect(result.cardsAdded).toBe(2);
    expect(result.imagesAdded).toBe(2);
    expect(result.missingImages).toContain(removedImageId);
    expect(result.invalidReviewItems).toBeGreaterThanOrEqual(1);
    expect(await target.imageCards.count()).toBe(2);
  });

  it("rejects invalid case graph content while importing the rest", async () => {
    const source = await seededDb();
    const { parsed } = await parseExported(source);
    const broken = structuredClone(parsed);
    const caseIndex = broken.data.cases.findIndex(
      (caseDef) => caseDef.id === STARTER_CASES[0].id,
    );
    const brokenCase = broken.data.cases[caseIndex];
    brokenCase.nodes = brokenCase.nodes.map((node) =>
      node.type === "decision"
        ? {
            ...node,
            choices: node.choices?.map((choice) => ({ ...choice, next: "missing" })),
          }
        : node,
    );
    const target = createDb();
    const result = await importBackup(broken, {
      mode: "replace",
      database: target,
      now: NOW,
    });
    expect(result.casesAdded).toBe(0);
    expect(result.invalidCases).toBe(1);
    expect(result.reviewItemsAdded).toBe(11);
    expect(await target.cases.count()).toBe(0);
    expect(await target.reviewItems.where("kind").equals("case").count()).toBe(0);
  });

  it("rebuilds missing review items for imported content", async () => {
    const source = await seededDb();
    const { parsed } = await parseExported(source);
    const altered = structuredClone(parsed);
    altered.data.reviewItems = altered.data.reviewItems.filter(
      (item) => item.id !== "case:starter-cap-001",
    );
    const target = createDb();
    const result = await importBackup(altered, {
      mode: "replace",
      database: target,
      now: NOW,
    });
    expect(result.rebuiltReviewItems).toBe(1);
    expect(result.reviewItemsAdded).toBe(11);
    expect(await target.reviewItems.get("case:starter-cap-001")).toBeDefined();
  });
});
