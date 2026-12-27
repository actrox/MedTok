import { db as defaultDb, type MedTokDB } from "../db";
import { validateCaseGraph } from "../cases/engine";
import {
  DRILL_TEMPLATE_BY_ID,
  mergeDrillTemplates,
  type DrillTemplateSyncResult,
} from "../drills";
import { createNewCardSchedule } from "../fsrs";
import { assetPath } from "../paths";
import {
  DEFAULT_SETTINGS,
  SEED_MARKER_KV_KEY,
  SEED_VERSION,
  SETTINGS_KV_KEY,
  imageCardSchema,
  reviewItemId,
  type CaseDef,
  type DrillTemplate,
  type ImageCard,
  type MedImage,
  type ReviewItem,
} from "../schema";
import {
  STARTER_CASES,
  STARTER_DRILL_IDS,
  STARTER_IMAGE_SEEDS,
  STARTER_CREATED_AT,
} from "../starter/content";
import { normalizeSettings } from "../settings";
import { validateImageFile } from "../image";
import { newId } from "../ids";

/* ------------------------------------------------------------------ */
/* Drill template metadata (code → DB)                                 */
/* ------------------------------------------------------------------ */

export async function ensureDrillTemplates(
  database: MedTokDB = defaultDb,
): Promise<DrillTemplateSyncResult> {
  const existing = await database.drillTemplates.toArray();
  const { rows, result } = mergeDrillTemplates(existing);
  if (rows.length > 0) await database.drillTemplates.bulkPut(rows);
  return result;
}

/** The table rows should always know about every code-defined template. */
function templateRows(
  database: MedTokDB,
  existing: DrillTemplate[],
): Promise<DrillTemplate[]> {
  const byId = new Map(existing.map((row) => [row.id, row]));
  return Promise.resolve(
    STARTER_DRILL_IDS.map((id) => byId.get(id)).filter(
      (row): row is DrillTemplate => Boolean(row),
    ),
  );
}

export function starterImageCardId(seedId: string): string {
  return `${seedId}-card`;
}

/* ------------------------------------------------------------------ */
/* Starter import                                                      */
/* ------------------------------------------------------------------ */

export interface StarterImportResult {
  imagesAdded: number;
  cardsAdded: number;
  casesAdded: number;
  drillItemsAdded: number;
  reviewItemsAdded: number;
  skipped: number;
  failed: string[];
}

interface FetchSeedResult {
  seed: (typeof STARTER_IMAGE_SEEDS)[number];
  image: MedImage;
}

async function fetchStarterImage(
  seed: (typeof STARTER_IMAGE_SEEDS)[number],
  fetchImpl: typeof fetch,
): Promise<FetchSeedResult> {
  const response = await fetchImpl(assetPath(`/data/starter/${seed.file}`), {
    cache: "force-cache",
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  const blob = new Blob([buffer], { type: seed.mime });
  const fileError = validateImageFile({
    name: seed.file,
    type: seed.mime,
    size: blob.size,
  });
  if (fileError) throw new Error(fileError);
  const image: MedImage = {
    id: seed.id,
    blob,
    mime: seed.mime,
    width: seed.width,
    height: seed.height,
    originalName: seed.file,
    source: "starter",
    license: seed.license,
    attribution: seed.attribution,
    createdAt: STARTER_CREATED_AT,
  };
  return { seed, image };
}

export interface SeedOptions {
  database?: MedTokDB;
  fetchImpl?: typeof fetch;
  now?: number;
}

/**
 * Add any missing starter content (images, cards, case, ABG review items).
 * Existing items are never overwritten and FSRS progress is preserved. This
 * is used on first launch and by "恢复示例内容" in Settings.
 */
export async function seedStarter(
  options: SeedOptions = {},
): Promise<StarterImportResult> {
  const database = options.database ?? defaultDb;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now();

  await ensureDrillTemplates(database);

  const [
    existingImages,
    existingCards,
    existingCases,
    existingItems,
    existingTemplates,
  ] = await Promise.all([
    database.images.toArray(),
    database.imageCards.toArray(),
    database.cases.toArray(),
    database.reviewItems.toArray(),
    database.drillTemplates.toArray(),
  ]);

  const imageIds = new Set(existingImages.map((image) => image.id));
  const cardIds = new Set(existingCards.map((card) => card.id));
  const caseIds = new Set(existingCases.map((caseDef) => caseDef.id));
  const itemIds = new Set(existingItems.map((item) => item.id));

  const failed: string[] = [];
  const newImages: MedImage[] = [];
  const newCards: ImageCard[] = [];
  const newCases: CaseDef[] = [];
  const newItems: ReviewItem[] = [];
  let skipped = 0;

  // 1) Fetch only images that are not stored yet.
  const missingImages = STARTER_IMAGE_SEEDS.filter(
    (seed) => !imageIds.has(seed.id),
  );
  const fetched = await Promise.all(
    missingImages.map(async (seed) => {
      try {
        return await fetchStarterImage(seed, fetchImpl);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "未知错误";
        failed.push(`示例图片 ${seed.file} 加载失败：${message}`);
        return null;
      }
    }),
  );
  for (const entry of fetched) {
    if (!entry) continue;
    imageIds.add(entry.image.id);
    newImages.push(entry.image);
  }

  // 2) Create missing image cards (only when their image is available).
  for (const seed of STARTER_IMAGE_SEEDS) {
    const cardId = starterImageCardId(seed.id);
    if (cardIds.has(cardId)) {
      skipped += 1;
      continue;
    }
    if (!imageIds.has(seed.id)) continue;
    const candidate: ImageCard = {
      id: cardId,
      imageId: seed.id,
      title: seed.title,
      prompt: seed.prompt,
      masks: seed.masks.map((mask) => ({ ...mask })),
      tags: [...seed.tags],
      difficulty: seed.difficulty,
      source: "starter",
      createdAt: STARTER_CREATED_AT,
    };
    const parsed = imageCardSchema.safeParse(candidate);
    if (!parsed.success) {
      failed.push(`示例卡片 ${seed.title} 校验失败`);
      continue;
    }
    cardIds.add(cardId);
    newCards.push(parsed.data);
  }

  // 3) Starter case.
  for (const caseDef of STARTER_CASES) {
    if (caseIds.has(caseDef.id)) {
      skipped += 1;
      continue;
    }
    const errors = validateCaseGraph(caseDef);
    if (errors.length > 0) {
      failed.push(`示例病例校验失败：${errors[0]}`);
      continue;
    }
    caseIds.add(caseDef.id);
    newCases.push(caseDef);
  }

  // 4) Review items for every starter image card / case / drill template that
  //    exists after this import. Missing items are rebuilt; existing progress
  //    is untouched.
  const addItem = (kind: ReviewItem["kind"], refId: string) => {
    const id = reviewItemId(kind, refId);
    if (itemIds.has(id)) return;
    const schedule = createNewCardSchedule(now);
    itemIds.add(id);
    newItems.push({
      id,
      kind,
      refId,
      due: schedule.due,
      srs: schedule.srs,
      createdAt: now,
    });
  };

  for (const seed of STARTER_IMAGE_SEEDS) {
    const cardId = starterImageCardId(seed.id);
    if (cardIds.has(cardId)) addItem("image", cardId);
  }
  for (const caseDef of STARTER_CASES) {
    if (caseIds.has(caseDef.id)) addItem("case", caseDef.id);
  }
  const templates = await templateRows(database, existingTemplates);
  const templateIdSet = new Set(templates.map((template) => template.id));
  for (const id of STARTER_DRILL_IDS) {
    if (!templateIdSet.has(id)) continue;
    const template = templates.find((row) => row.id === id);
    const itemId = reviewItemId("drill", id);
    if (itemIds.has(itemId)) continue;
    const schedule = createNewCardSchedule(now);
    itemIds.add(itemId);
    newItems.push({
      id: itemId,
      kind: "drill",
      refId: id,
      due: schedule.due,
      srs: schedule.srs,
      createdAt: now,
      ...(template && !template.enabled ? { suspended: true } : {}),
    });
  }

  // 5) Write everything atomically.
  if (
    newImages.length > 0 ||
    newCards.length > 0 ||
    newCases.length > 0 ||
    newItems.length > 0
  ) {
    await database.transaction(
      "rw",
      database.images,
      database.imageCards,
      database.cases,
      database.reviewItems,
      async () => {
        await database.images.bulkPut(newImages);
        await database.imageCards.bulkPut(newCards);
        await database.cases.bulkPut(newCases);
        await database.reviewItems.bulkPut(newItems);
      },
    );
  }

  return {
    imagesAdded: newImages.length,
    cardsAdded: newCards.length,
    casesAdded: newCases.length,
    drillItemsAdded: newItems.filter((item) => item.kind === "drill").length,
    reviewItemsAdded: newItems.length,
    skipped,
    failed,
  };
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

export interface BootResult {
  templates: DrillTemplateSyncResult;
  starter: StarterImportResult | null;
  settings: ReturnType<typeof normalizeSettings>;
}

/**
 * Idempotent boot: sync code-defined drill templates, ensure defaults exist,
 * and seed starter content exactly once (marker prevents re-adding items the
 * user deleted). Failures leave the marker unset so the next launch retries.
 */
export async function ensureBoot(
  options: SeedOptions = {},
): Promise<BootResult> {
  const database = options.database ?? defaultDb;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now();

  const templates = await ensureDrillTemplates(database);

  const settingsRecord = await database.kv.get(SETTINGS_KV_KEY);
  const settings = normalizeSettings(settingsRecord?.value);
  if (JSON.stringify(settingsRecord?.value) !== JSON.stringify(settings)) {
    await database.kv.put({ key: SETTINGS_KV_KEY, value: settings });
  }

  const marker = await database.kv.get(SEED_MARKER_KV_KEY);
  const markerVersion =
    marker && typeof marker.value === "number" ? marker.value : 0;
  let starter: StarterImportResult | null = null;
  if (markerVersion < SEED_VERSION) {
    starter = await seedStarter({ database, fetchImpl, now });
    if (starter.failed.length === 0) {
      await database.kv.put({ key: SEED_MARKER_KV_KEY, value: SEED_VERSION });
    }
  }

  return { templates, starter, settings };
}
