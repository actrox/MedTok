import { db as defaultDb, type MedTokDB } from "../db";
import { makeNewReviewItem } from "../db-actions";
import {
  CASE_PACK_SCHEMA_VERSION,
  casePackSchema,
  type CaseDef,
  type CaseDefInput,
} from "../schema";
import { validateCaseGraph } from "./engine";

export class CasePackError extends Error {
  issues: string[];
  constructor(message: string, issues: string[] = []) {
    super(message);
    this.name = "CasePackError";
    this.issues = issues;
  }
}

export interface ParsedCasePack {
  packId: string;
  title: string;
  author: string;
  license?: string;
  reviewedBy?: string;
  cases: CaseDef[];
}

/**
 * Parse + validate a CasePack. Every case is normalized to `source: "pack"`
 * and gets a creation timestamp; graph errors prevent import of the whole pack
 * so a bad file cannot leave half the content behind.
 */
export function parseCasePack(
  raw: unknown,
  now: number = Date.now(),
): ParsedCasePack {
  const parsed = casePackSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "（根）";
      return `${path}：${issue.message}`;
    });
    throw new CasePackError("病例包格式校验失败。", issues);
  }
  const pack = parsed.data;
  const issues: string[] = [];
  const normalized: CaseDef[] = [];
  pack.cases.forEach((input: CaseDefInput, index: number) => {
    const label = input.title || input.id || `第 ${index + 1} 个病例`;
    const candidate: CaseDef = {
      ...input,
      // Pack content always becomes pack content, regardless of an embedded
      // "starter" label in the file.
      source: "pack",
      createdAt: input.createdAt ?? now,
      reviewedBy: input.reviewedBy ?? pack.reviewedBy,
    };
    const graphIssues = validateCaseGraph(candidate);
    if (graphIssues.length > 0) {
      for (const issue of graphIssues) {
        issues.push(`${label}：${issue}`);
      }
      return;
    }
    normalized.push(candidate);
  });
  if (issues.length > 0) {
    throw new CasePackError("病例包内的病例校验失败。", issues);
  }
  if (normalized.length === 0) {
    throw new CasePackError("病例包中没有可用病例。");
  }
  return {
    packId: pack.packId,
    title: pack.title,
    author: pack.author,
    license: pack.license,
    reviewedBy: pack.reviewedBy,
    cases: normalized,
  };
}

export interface CasePackImportOptions {
  database?: MedTokDB;
  now?: number;
}

export interface CasePackImportResult {
  packId: string;
  title: string;
  casesAdded: number;
  casesSkipped: number;
  reviewItemsAdded: number;
  unreviewedCases: number;
}

export async function importCasePack(
  raw: unknown,
  options: CasePackImportOptions = {},
): Promise<CasePackImportResult> {
  const database = options.database ?? defaultDb;
  const now = options.now ?? Date.now();
  const pack = parseCasePack(raw, now);

  return database.transaction(
    "rw",
    database.cases,
    database.reviewItems,
    async () => {
      let casesAdded = 0;
      let casesSkipped = 0;
      let reviewItemsAdded = 0;
      for (const caseDef of pack.cases) {
        const existing = await database.cases.get(caseDef.id);
        if (existing) {
          casesSkipped += 1;
          continue;
        }
        await database.cases.put(caseDef);
        casesAdded += 1;
        const itemId = `case:${caseDef.id}`;
        const item = await database.reviewItems.get(itemId);
        if (!item) {
          await database.reviewItems.put(
            makeNewReviewItem("case", caseDef.id, now),
          );
          reviewItemsAdded += 1;
        }
      }
      return {
        packId: pack.packId,
        title: pack.title,
        casesAdded,
        casesSkipped,
        reviewItemsAdded,
        unreviewedCases: pack.cases.filter((caseDef) => !caseDef.reviewedBy)
          .length,
      };
    },
  );
}

/** A minimal, non-medical CasePack skeleton for teachers/authoring tests. */
export function emptyCasePackTemplate(now: number = Date.now()): unknown {
  return {
    schemaVersion: CASE_PACK_SCHEMA_VERSION,
    packId: `local-pack-${now}`,
    title: "教学病例包（示例结构）",
    author: "你的名字",
    license: "CC BY 4.0",
    reviewedBy: "审核老师（可选）",
    cases: [
      {
        id: `case-${now}`,
        title: "病例标题（请替换）",
        specialty: "专科",
        difficulty: 2,
        tags: ["tag"],
        estimatedMinutes: 8,
        version: 1,
        author: "作者",
        reviewedBy: "审核老师",
        reviewedAt: "2026-12-25",
        references: ["参考文献"],
        disclaimer: "虚构教学病例，不用于临床决策。",
        objectives: [{ id: "obj-1", title: "教学目标" }],
        startNodeId: "start",
        maxScore: 5,
        nodes: [
          {
            id: "start",
            type: "info",
            title: "病史",
            body: "（在此填写虚构病例的病史与查体。）",
            next: "q1",
          },
          {
            id: "q1",
            type: "decision",
            title: "下一步",
            body: "下一步最合适的是？",
            choices: [
              {
                id: "a",
                label: "选项 A",
                next: "end",
                score: 5,
                objectiveId: "obj-1",
                feedback: "（选项 A 的反馈与依据。）",
              },
              {
                id: "b",
                label: "选项 B",
                next: "end",
                score: 0,
                objectiveId: "obj-1",
                feedback: "（选项 B 的反馈与依据。）",
              },
            ],
          },
          {
            id: "end",
            type: "ending",
            title: "总结",
            body: "（病例总结与学习要点。）",
          },
        ],
        source: "pack",
        createdAt: now,
      },
    ],
  };
}
