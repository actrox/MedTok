import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { MedTokDB } from "../db";
import {
  CasePackError,
  emptyCasePackTemplate,
  importCasePack,
  parseCasePack,
} from "./pack";
import type { CaseDefInput } from "../schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const openDatabases: MedTokDB[] = [];

function createDb(): MedTokDB {
  const database = new MedTokDB(`medtok-pack-test-${randomUUID()}`);
  openDatabases.push(database);
  return database;
}

interface MutablePack {
  schemaVersion: number;
  packId: string;
  title: string;
  author: string;
  license?: string;
  reviewedBy?: string;
  cases: CaseDefInput[];
}

function packTemplate(): MutablePack {
  return emptyCasePackTemplate(NOW) as unknown as MutablePack;
}

afterEach(async () => {
  while (openDatabases.length > 0) {
    const database = openDatabases.pop();
    if (database) await database.delete();
  }
});

describe("parseCasePack", () => {
  it("normalizes source, timestamps and pack-level reviewers", () => {
    const pack = packTemplate();
    const inputCase = pack.cases[0];
    inputCase.source = "starter";
    inputCase.reviewedBy = undefined;
    inputCase.reviewedAt = undefined;
    pack.reviewedBy = "王老师";
    const parsed = parseCasePack(pack, NOW);
    expect(parsed.packId).toBe(pack.packId);
    expect(parsed.cases).toHaveLength(1);
    expect(parsed.cases[0].source).toBe("pack");
    expect(parsed.cases[0].createdAt).toBe(NOW);
    expect(parsed.cases[0].reviewedBy).toBe("王老师");
    expect(parsed.reviewedBy).toBe("王老师");
  });

  it("reports structural and graph errors with useful paths", () => {
    expect(() => parseCasePack(null)).toThrow(CasePackError);
    expect(() => parseCasePack({ schemaVersion: 99 })).toThrow(CasePackError);

    const pack = packTemplate();
    pack.cases[0].title = "坏病例";
    const start = pack.cases[0].nodes.find((node) => node.id === "start");
    expect(start).toBeDefined();
    const broken = packTemplate();
    if (broken.cases[0].nodes[1].type === "decision") {
      broken.cases[0].nodes[1].choices![0].next = "missing";
    }
    try {
      parseCasePack(broken, NOW);
      throw new Error("should have thrown");
    } catch (caught) {
      expect(caught).toBeInstanceOf(CasePackError);
      const error = caught as CasePackError;
      expect(error.issues.join("\n")).toContain("不存在的节点");
      expect(error.issues.join("\n")).toContain("病例");
    }
  });

  it("rejects the whole pack when one case is invalid", () => {
    const pack = packTemplate();
    const brokenCase = structuredClone(pack.cases[0]);
    brokenCase.id = "broken-case";
    brokenCase.title = "坏病例";
    if (brokenCase.nodes[1].type === "decision") {
      brokenCase.nodes[1].choices![0].next = "ghost";
    }
    pack.cases.push(brokenCase);
    expect(() => parseCasePack(pack, NOW)).toThrow(CasePackError);
  });
});

describe("importCasePack", () => {
  it("adds new cases and review items, then skips duplicates", async () => {
    const db = createDb();
    const pack = packTemplate();
    const first = await importCasePack(pack, { database: db, now: NOW });
    expect(first).toMatchObject({
      packId: pack.packId,
      casesAdded: 1,
      casesSkipped: 0,
      reviewItemsAdded: 1,
      unreviewedCases: 0,
    });
    const cases = await db.cases.toArray();
    expect(cases).toHaveLength(1);
    expect(cases[0].source).toBe("pack");
    expect(cases[0].reviewedBy).toBe("审核老师");
    expect(await db.reviewItems.get(`case:${cases[0].id}`)).toBeDefined();

    const second = await importCasePack(pack, { database: db, now: NOW + 1000 });
    expect(second.casesAdded).toBe(0);
    expect(second.casesSkipped).toBe(1);
    expect(second.reviewItemsAdded).toBe(0);
    expect(await db.cases.count()).toBe(1);
  });

  it("counts unreviewed cases when neither pack nor case is reviewed", async () => {
    const db = createDb();
    const pack = packTemplate();
    pack.reviewedBy = undefined;
    pack.packId = `unreviewed-${NOW}`;
    pack.cases[0].id = `unreviewed-case-${NOW}`;
    pack.cases[0].reviewedBy = undefined;
    pack.cases[0].reviewedAt = undefined;
    const result = await importCasePack(pack, { database: db, now: NOW });
    expect(result.casesAdded).toBe(1);
    expect(result.unreviewedCases).toBe(1);
    expect((await db.cases.get(`unreviewed-case-${NOW}`))?.reviewedBy).toBeUndefined();
  });

  it("leaves the database unchanged when any case in the pack is invalid", async () => {
    const db = createDb();
    const pack = packTemplate();
    const broken = structuredClone(pack.cases[0]);
    broken.id = "partial-case";
    if (broken.nodes[1].type === "decision") {
      broken.nodes[1].choices![0].next = "ghost";
    }
    pack.cases.push(broken);
    await expect(importCasePack(pack, { database: db, now: NOW })).rejects.toThrow(
      CasePackError,
    );
    expect(await db.cases.count()).toBe(0);
    expect(await db.reviewItems.count()).toBe(0);
  });

  it("rejects malformed JSON-shaped objects", async () => {
    const db = createDb();
    await expect(
      importCasePack({ schemaVersion: 1, packId: "x" }, { database: db, now: NOW }),
    ).rejects.toThrow(CasePackError);
    expect(await db.cases.count()).toBe(0);
  });
});
