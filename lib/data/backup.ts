import JSZip from "jszip";
import { db as defaultDb, type MedTokDB } from "../db";
import { makeNewReviewItem } from "../db-actions";
import { validateCaseGraph } from "../cases/engine";
import { MAX_IMAGE_BYTES } from "../image";
import { normalizeSettings } from "../settings";
import {
  APP_NAME,
  APP_VERSION,
  BACKUP_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  SEED_MARKER_KV_KEY,
  SEED_VERSION,
  SETTINGS_KV_KEY,
  backupDataSchema,
  backupManifestSchema,
  reviewItemId,
  type BackupData,
  type BackupManifest,
  type CaseDef,
  type ImageMime,
  type MedImage,
  type ReviewKind,
} from "../schema";
import { dayKey } from "../time";

export class BackupError extends Error {
  issues: string[];
  constructor(message: string, issues: string[] = []) {
    super(message);
    this.name = "BackupError";
    this.issues = issues;
  }
}

const MAX_DATA_JSON_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 400 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 30_000;

export interface BackupExport {
  blob: Blob;
  filename: string;
  imageCount: number;
  manifest: BackupManifest;
}

function extensionForMime(mime: ImageMime): string {
  if (mime === "image/webp") return "webp";
  if (mime === "image/jpeg") return "jpg";
  return "png";
}

/** Build the medtok-backup-YYYY-MM-DD.zip archive from the local database. */
export async function exportBackup(
  database: MedTokDB = defaultDb,
  now: number = Date.now(),
): Promise<BackupExport> {
  const [
    reviewItems,
    images,
    imageCards,
    drillTemplates,
    cases,
    reviews,
    caseSessions,
    settingsRecord,
  ] = await Promise.all([
    database.reviewItems.toArray(),
    database.images.toArray(),
    database.imageCards.toArray(),
    database.drillTemplates.toArray(),
    database.cases.toArray(),
    database.reviews.toArray(),
    database.caseSessions.toArray(),
    database.kv.get(SETTINGS_KV_KEY),
  ]);

  const settings = normalizeSettings(settingsRecord?.value);
  const data: BackupData = backupDataSchema.parse({
    reviewItems,
    images: images.map(({ blob: _blob, ...meta }) => meta),
    imageCards,
    drillTemplates,
    cases,
    reviews,
    caseSessions,
    settings,
  });
  const manifest: BackupManifest = {
    app: APP_NAME,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date(now).toISOString(),
  };

  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  zip.file("data.json", JSON.stringify(data, null, 2));
  for (const image of images) {
    const path = `images/${image.id}.${extensionForMime(image.mime)}`;
    zip.file(path, await image.blob.arrayBuffer(), {
      binary: true,
      compression: "STORE",
    });
  }
  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  return {
    blob,
    filename: `medtok-backup-${dayKey(now)}.zip`,
    imageCount: images.length,
    manifest,
  };
}

export interface ParsedBackup {
  manifest: BackupManifest;
  data: BackupData;
  images: Map<string, Blob>;
  missingImages: string[];
}

/** Parse + validate a backup ZIP without touching the database. */
export async function parseBackupFile(
  input: Blob | ArrayBuffer | Uint8Array,
): Promise<ParsedBackup> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch {
    throw new BackupError("不是有效的 ZIP 备份文件。");
  }
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new BackupError("备份文件包含过多文件，已拒绝导入。");
  }

  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) throw new BackupError("备份缺少 manifest.json。");
  let manifestJson: unknown;
  try {
    manifestJson = JSON.parse(await manifestFile.async("string"));
  } catch {
    throw new BackupError("manifest.json 不是有效的 JSON。");
  }
  const manifestParsed = backupManifestSchema.safeParse(manifestJson);
  if (!manifestParsed.success) {
    const rawVersion =
      typeof manifestJson === "object" && manifestJson !== null
        ? (manifestJson as { schemaVersion?: unknown }).schemaVersion
        : undefined;
    if (rawVersion !== undefined && rawVersion !== BACKUP_SCHEMA_VERSION) {
      throw new BackupError(
        `不支持的备份版本（schemaVersion=${String(rawVersion)}）；当前只支持 v${BACKUP_SCHEMA_VERSION}。`,
      );
    }
    throw new BackupError("manifest.json 不是 MedTok 备份或已损坏。");
  }
  const manifest = manifestParsed.data;

  const dataFile = zip.file("data.json");
  if (!dataFile) throw new BackupError("备份缺少 data.json。");
  const dataText = await dataFile.async("string");
  if (dataText.length > MAX_DATA_JSON_BYTES) {
    throw new BackupError("data.json 过大，已拒绝导入。");
  }
  let dataJson: unknown;
  try {
    dataJson = JSON.parse(dataText);
  } catch {
    throw new BackupError("data.json 不是有效的 JSON。");
  }
  const dataParsed = backupDataSchema.safeParse(dataJson);
  if (!dataParsed.success) {
    throw new BackupError(
      "备份数据结构校验失败。",
      dataParsed.error.issues.slice(0, 20).map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "（根）";
        return `${path}：${issue.message}`;
      }),
    );
  }
  const data = dataParsed.data;

  const imageFiles = entries.filter((entry) =>
    entry.name.startsWith("images/"),
  );
  const images = new Map<string, Blob>();
  const missingImages: string[] = [];
  let totalImageBytes = 0;
  const seen = new Set<string>();

  for (const meta of data.images) {
    if (seen.has(meta.id)) {
      throw new BackupError(`备份中图片 id 重复：${meta.id}`);
    }
    seen.add(meta.id);
    const match = imageFiles.find(
      (entry) =>
        entry.name.startsWith(`images/${meta.id}.`) &&
        entry.name.length > `images/${meta.id}.`.length,
    );
    if (!match) {
      missingImages.push(meta.id);
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = await match.async("uint8array");
    } catch {
      missingImages.push(meta.id);
      continue;
    }
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new BackupError(`图片 ${meta.id} 超过 10 MB 上限，已拒绝导入。`);
    }
    totalImageBytes += bytes.length;
    if (totalImageBytes > MAX_TOTAL_IMAGE_BYTES) {
      throw new BackupError("备份图片总大小过大，已拒绝导入。");
    }
    images.set(meta.id, new Blob([bytes as unknown as BlobPart], { type: meta.mime }));
  }

  return { manifest, data, images, missingImages };
}

export type BackupImportMode = "merge" | "replace";

export interface BackupImportOptions {
  mode?: BackupImportMode;
  database?: MedTokDB;
  now?: number;
}

export interface BackupImportResult {
  mode: BackupImportMode;
  imagesAdded: number;
  imagesSkipped: number;
  missingImages: string[];
  cardsAdded: number;
  cardsSkipped: number;
  invalidCards: number;
  casesAdded: number;
  casesSkipped: number;
  invalidCases: number;
  templatesAdded: number;
  templatesSkipped: number;
  reviewItemsAdded: number;
  reviewItemsSkipped: number;
  invalidReviewItems: number;
  rebuiltReviewItems: number;
  reviewsAdded: number;
  reviewsSkipped: number;
  invalidReviews: number;
  sessionsAdded: number;
  sessionsSkipped: number;
  invalidSessions: number;
  settingsImported: boolean;
}

function emptyResult(mode: BackupImportMode): BackupImportResult {
  return {
    mode,
    imagesAdded: 0,
    imagesSkipped: 0,
    missingImages: [],
    cardsAdded: 0,
    cardsSkipped: 0,
    invalidCards: 0,
    casesAdded: 0,
    casesSkipped: 0,
    invalidCases: 0,
    templatesAdded: 0,
    templatesSkipped: 0,
    reviewItemsAdded: 0,
    reviewItemsSkipped: 0,
    invalidReviewItems: 0,
    rebuiltReviewItems: 0,
    reviewsAdded: 0,
    reviewsSkipped: 0,
    invalidReviews: 0,
    sessionsAdded: 0,
    sessionsSkipped: 0,
    invalidSessions: 0,
    settingsImported: false,
  };
}

/**
 * Import a parsed backup. `merge` keeps existing rows and adds missing ones;
 * `replace` clears the local database first. All writes happen in one
 * transaction, so a failure never leaves a half-imported library behind.
 */
export async function importBackup(
  parsed: ParsedBackup,
  options: BackupImportOptions = {},
): Promise<BackupImportResult> {
  const database = options.database ?? defaultDb;
  const mode = options.mode ?? "merge";
  const now = options.now ?? Date.now();
  const result = emptyResult(mode);
  const missingImageSet = new Set(parsed.missingImages);

  return database.transaction(
    "rw",
    [
      database.reviewItems,
      database.images,
      database.imageCards,
      database.drillTemplates,
      database.cases,
      database.reviews,
      database.caseSessions,
      database.kv,
    ],
    async () => {
      if (mode === "replace") {
        await database.reviewItems.clear();
        await database.images.clear();
        await database.imageCards.clear();
        await database.drillTemplates.clear();
        await database.cases.clear();
        await database.reviews.clear();
        await database.caseSessions.clear();
        await database.kv.clear();
      }

      /* Images --------------------------------------------------------- */
      const existingImages = await database.images.toArray();
      const imageIds = new Set(existingImages.map((image) => image.id));
      for (const meta of parsed.data.images) {
        if (imageIds.has(meta.id)) {
          result.imagesSkipped += 1;
          continue;
        }
        const blob = parsed.images.get(meta.id);
        if (!blob) {
          missingImageSet.add(meta.id);
          continue;
        }
        const image: MedImage = { ...meta, blob };
        await database.images.put(image);
        imageIds.add(meta.id);
        result.imagesAdded += 1;
      }

      /* Drill templates ------------------------------------------------ */
      const existingTemplates = await database.drillTemplates.toArray();
      const templateIds = new Set(existingTemplates.map((template) => template.id));
      const templateEnabled = new Map(
        existingTemplates.map((template) => [template.id, template.enabled]),
      );
      for (const template of parsed.data.drillTemplates) {
        if (templateIds.has(template.id)) {
          result.templatesSkipped += 1;
          continue;
        }
        await database.drillTemplates.put(template);
        templateIds.add(template.id);
        templateEnabled.set(template.id, template.enabled);
        result.templatesAdded += 1;
      }

      /* Image cards ---------------------------------------------------- */
      const existingCards = await database.imageCards.toArray();
      const cardIds = new Set(existingCards.map((card) => card.id));
      for (const card of parsed.data.imageCards) {
        if (cardIds.has(card.id)) {
          result.cardsSkipped += 1;
          continue;
        }
        if (!imageIds.has(card.imageId)) {
          result.invalidCards += 1;
          continue;
        }
        await database.imageCards.put(card);
        cardIds.add(card.id);
        result.cardsAdded += 1;
      }

      /* Cases ---------------------------------------------------------- */
      const existingCases = await database.cases.toArray();
      const caseIds = new Set(existingCases.map((caseDef) => caseDef.id));
      for (const caseDef of parsed.data.cases) {
        if (caseIds.has(caseDef.id)) {
          result.casesSkipped += 1;
          continue;
        }
        if (validateCaseGraph(caseDef as CaseDef).length > 0) {
          result.invalidCases += 1;
          continue;
        }
        await database.cases.put(caseDef);
        caseIds.add(caseDef.id);
        result.casesAdded += 1;
      }

      /* Review items --------------------------------------------------- */
      const existingItems = await database.reviewItems.toArray();
      const itemIds = new Set(existingItems.map((item) => item.id));
      const contentExists = (kind: ReviewKind, refId: string): boolean => {
        if (kind === "image") return cardIds.has(refId);
        if (kind === "drill") return templateIds.has(refId);
        return caseIds.has(refId);
      };

      for (const item of parsed.data.reviewItems) {
        if (item.id !== reviewItemId(item.kind, item.refId)) {
          result.invalidReviewItems += 1;
          continue;
        }
        if (!contentExists(item.kind, item.refId)) {
          result.invalidReviewItems += 1;
          continue;
        }
        if (itemIds.has(item.id)) {
          result.reviewItemsSkipped += 1;
          continue;
        }
        await database.reviewItems.put(item);
        itemIds.add(item.id);
        result.reviewItemsAdded += 1;
      }

      // Rebuild missing review items for every piece of content.
      const rebuildItem = async (kind: ReviewKind, refId: string) => {
        const id = reviewItemId(kind, refId);
        if (itemIds.has(id)) return;
        const item = makeNewReviewItem(kind, refId, now);
        if (
          kind === "drill" &&
          templateEnabled.has(refId) &&
          templateEnabled.get(refId) === false
        ) {
          item.suspended = true;
        }
        await database.reviewItems.put(item);
        itemIds.add(id);
        result.rebuiltReviewItems += 1;
      };
      for (const cardId of cardIds) await rebuildItem("image", cardId);
      for (const templateId of templateIds) await rebuildItem("drill", templateId);
      for (const caseId of caseIds) await rebuildItem("case", caseId);

      // Template enable and review-item suspension are one switch.
      const drillItems = await database.reviewItems
        .where("kind")
        .equals("drill")
        .toArray();
      for (const item of drillItems) {
        const enabled = templateEnabled.get(item.refId);
        if (enabled === undefined) continue;
        const shouldSuspend = !enabled;
        if (Boolean(item.suspended) !== shouldSuspend) {
          await database.reviewItems.put({ ...item, suspended: shouldSuspend });
        }
      }

      /* Reviews -------------------------------------------------------- */
      const existingReviewIds = new Set(
        (await database.reviews.toArray()).map((review) => review.id),
      );
      for (const review of parsed.data.reviews) {
        if (!itemIds.has(review.reviewItemId)) {
          result.invalidReviews += 1;
          continue;
        }
        if (existingReviewIds.has(review.id)) {
          result.reviewsSkipped += 1;
          continue;
        }
        await database.reviews.put(review);
        existingReviewIds.add(review.id);
        result.reviewsAdded += 1;
      }

      /* Case sessions -------------------------------------------------- */
      const existingSessionIds = new Set(
        (await database.caseSessions.toArray()).map((session) => session.id),
      );
      for (const session of parsed.data.caseSessions) {
        if (!caseIds.has(session.caseId)) {
          result.invalidSessions += 1;
          continue;
        }
        if (existingSessionIds.has(session.id)) {
          result.sessionsSkipped += 1;
          continue;
        }
        await database.caseSessions.put(session);
        existingSessionIds.add(session.id);
        result.sessionsAdded += 1;
      }

      /* Settings + seed marker ---------------------------------------- */
      if (parsed.data.settings) {
        await database.kv.put({
          key: SETTINGS_KV_KEY,
          value: normalizeSettings(parsed.data.settings),
        });
        result.settingsImported = true;
      } else if (mode === "replace") {
        await database.kv.put({
          key: SETTINGS_KV_KEY,
          value: DEFAULT_SETTINGS,
        });
      }
      if (mode === "replace") {
        await database.kv.put({
          key: SEED_MARKER_KV_KEY,
          value: SEED_VERSION,
        });
      }

      result.missingImages = Array.from(missingImageSet);
      return result;
    },
  );
}
