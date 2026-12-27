import { db as defaultDb, type MedTokDB } from "./db";
import { startSession } from "./cases/engine";
import { createNewCardSchedule, emptySrs, reviewCard } from "./fsrs";
import { newId } from "./ids";
import {
  reviewItemId,
  type CaseDef,
  type CaseSession,
  type ImageCard,
  type MedImage,
  type RatingValue,
  type Review,
  type ReviewDetail,
  type ReviewItem,
  type ReviewKind,
} from "./schema";

/* ------------------------------------------------------------------ */
/* Review items                                                        */
/* ------------------------------------------------------------------ */

export function makeNewReviewItem(
  kind: ReviewKind,
  refId: string,
  now: number = Date.now(),
): ReviewItem {
  const schedule = createNewCardSchedule(now);
  return {
    id: reviewItemId(kind, refId),
    kind,
    refId,
    due: schedule.due,
    srs: schedule.srs,
    createdAt: now,
  };
}

export interface RateReviewParams {
  itemId: string;
  rating: RatingValue;
  correct?: boolean | null;
  elapsedMs: number;
  detail?: ReviewDetail;
  now?: number;
  retention?: number;
}

export interface RateReviewResult {
  item: ReviewItem;
  review: Review;
}

/** Apply a rating to one review item and append the shared review history. */
export async function rateReviewItem(
  params: RateReviewParams,
  database: MedTokDB = defaultDb,
): Promise<RateReviewResult> {
  return database.transaction(
    "rw",
    database.reviewItems,
    database.reviews,
    async () => {
      const item = await database.reviewItems.get(params.itemId);
      if (!item) throw new Error("找不到复习项，可能已被删除。");
      const now = params.now ?? Date.now();
      const wasNew = item.srs.state === 0;
      const schedule = reviewCard(
        item.due,
        item.srs,
        params.rating,
        now,
        params.retention ?? 0.9,
      );
      const nextItem: ReviewItem = {
        ...item,
        due: schedule.due,
        srs: schedule.srs,
        lastShownAt: now,
      };
      const review: Review = {
        id: newId("review"),
        reviewItemId: item.id,
        kind: item.kind,
        refId: item.refId,
        at: now,
        rating: params.rating,
        correct: params.correct ?? null,
        wasNew,
        elapsedMs: Math.max(0, params.elapsedMs),
        ...(params.detail ? { detail: params.detail } : {}),
      };
      await database.reviewItems.put(nextItem);
      await database.reviews.put(review);
      return { item: nextItem, review };
    },
  );
}

export async function toggleReviewItemSuspended(
  itemId: string,
  database: MedTokDB = defaultDb,
): Promise<ReviewItem | null> {
  return database.transaction("rw", database.reviewItems, async () => {
    const item = await database.reviewItems.get(itemId);
    if (!item) return null;
    const next = { ...item, suspended: !item.suspended };
    await database.reviewItems.put(next);
    return next;
  });
}

export async function toggleReviewItemFlagged(
  itemId: string,
  database: MedTokDB = defaultDb,
): Promise<ReviewItem | null> {
  return database.transaction("rw", database.reviewItems, async () => {
    const item = await database.reviewItems.get(itemId);
    if (!item) return null;
    const next = { ...item, flagged: !item.flagged };
    await database.reviewItems.put(next);
    return next;
  });
}

export async function resetReviewItemProgress(
  itemId: string,
  now: number = Date.now(),
  database: MedTokDB = defaultDb,
): Promise<ReviewItem | null> {
  return database.transaction("rw", database.reviewItems, async () => {
    const item = await database.reviewItems.get(itemId);
    if (!item) return null;
    const schedule = emptySrs(now);
    const next: ReviewItem = { ...item, due: schedule.due, srs: schedule.srs };
    await database.reviewItems.put(next);
    return next;
  });
}

/* ------------------------------------------------------------------ */
/* Image cards                                                         */
/* ------------------------------------------------------------------ */

/** Save a newly created image + card + its new review item together. */
export async function createImageCard(
  image: MedImage,
  card: ImageCard,
  now: number = Date.now(),
  database: MedTokDB = defaultDb,
): Promise<ImageCard> {
  return database.transaction(
    "rw",
    database.images,
    database.imageCards,
    database.reviewItems,
    async () => {
      await database.images.put(image);
      await database.imageCards.put(card);
      await database.reviewItems.put(
        makeNewReviewItem("image", card.id, now),
      );
      return card;
    },
  );
}

/** Update card content without touching FSRS (unless resetProgress is set). */
export async function updateImageCard(
  card: ImageCard,
  options: { resetProgress?: boolean; now?: number } = {},
  database: MedTokDB = defaultDb,
): Promise<ImageCard> {
  const now = options.now ?? Date.now();
  return database.transaction(
    "rw",
    database.imageCards,
    database.reviewItems,
    async () => {
      const nextCard = { ...card, editedAt: now };
      await database.imageCards.put(nextCard);
      if (options.resetProgress) {
        const itemId = reviewItemId("image", card.id);
        const item = await database.reviewItems.get(itemId);
        const schedule = emptySrs(now);
        if (item) {
          await database.reviewItems.put({
            ...item,
            due: schedule.due,
            srs: schedule.srs,
          });
        } else {
          await database.reviewItems.put(
            makeNewReviewItem("image", card.id, now),
          );
        }
      }
      return nextCard;
    },
  );
}

/** Delete a card, its reviews and (when unreferenced) its image. */
export async function deleteImageCard(
  cardId: string,
  database: MedTokDB = defaultDb,
): Promise<void> {
  await database.transaction(
    "rw",
    database.imageCards,
    database.images,
    database.reviewItems,
    database.reviews,
    async () => {
      const card = await database.imageCards.get(cardId);
      if (!card) return;
      await database.imageCards.delete(cardId);
      await database.reviewItems.delete(reviewItemId("image", cardId));
      await database.reviews
        .where("refId")
        .equals(cardId)
        .filter((review) => review.kind === "image")
        .delete();
      const remaining = await database.imageCards
        .where("imageId")
        .equals(card.imageId)
        .count();
      if (remaining === 0) await database.images.delete(card.imageId);
    },
  );
}

/* ------------------------------------------------------------------ */
/* Drill templates                                                     */
/* ------------------------------------------------------------------ */

/**
 * Enable/disable a template. Disabling also suspends its review item so it
 * does not enter the queue; enabling creates the review item if it is missing.
 */
export async function setDrillTemplateEnabled(
  templateId: string,
  enabled: boolean,
  now: number = Date.now(),
  database: MedTokDB = defaultDb,
): Promise<void> {
  await database.transaction(
    "rw",
    database.drillTemplates,
    database.reviewItems,
    async () => {
      const template = await database.drillTemplates.get(templateId);
      if (!template) throw new Error("判读模板不存在。");
      await database.drillTemplates.put({ ...template, enabled });
      const itemId = reviewItemId("drill", templateId);
      const item = await database.reviewItems.get(itemId);
      if (item) {
        await database.reviewItems.put({ ...item, suspended: !enabled });
      } else if (enabled) {
        await database.reviewItems.put(
          makeNewReviewItem("drill", templateId, now),
        );
      }
    },
  );
}

/* ------------------------------------------------------------------ */
/* Cases                                                               */
/* ------------------------------------------------------------------ */

async function inProgressSessions(
  caseId: string,
  database: MedTokDB,
): Promise<CaseSession[]> {
  const sessions = await database.caseSessions
    .where("caseId")
    .equals(caseId)
    .toArray();
  return sessions
    .filter((session) => session.status === "in_progress")
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Resume an in-progress session (same case version) or start a new one.
 * `forceNew` abandons existing in-progress sessions, used by "重玩".
 */
export async function beginCaseSession(
  caseDef: CaseDef,
  options: { forceNew?: boolean; now?: number; database?: MedTokDB } = {},
): Promise<CaseSession> {
  const database = options.database ?? defaultDb;
  const now = options.now ?? Date.now();
  return database.transaction("rw", database.caseSessions, async () => {
    const existing = await inProgressSessions(caseDef.id, database);
    if (!options.forceNew) {
      const resumable = existing.find(
        (session) => session.caseVersion === caseDef.version,
      );
      if (resumable) return resumable;
    }
    for (const session of existing) {
      await database.caseSessions.put({
        ...session,
        status: "abandoned",
        updatedAt: now,
      });
    }
    const session = startSession(caseDef, now);
    await database.caseSessions.put(session);
    return session;
  });
}

export async function saveCaseSession(
  session: CaseSession,
  database: MedTokDB = defaultDb,
): Promise<void> {
  await database.caseSessions.put(session);
}

export async function abandonCaseSession(
  sessionId: string,
  now: number = Date.now(),
  database: MedTokDB = defaultDb,
): Promise<CaseSession | null> {
  return database.transaction("rw", database.caseSessions, async () => {
    const session = await database.caseSessions.get(sessionId);
    if (!session) return null;
    const next: CaseSession = {
      ...session,
      status: "abandoned",
      updatedAt: now,
    };
    await database.caseSessions.put(next);
    return next;
  });
}

export interface CompleteCaseParams {
  sessionId: string;
  rating: RatingValue;
  elapsedMs: number;
  now?: number;
  retention?: number;
}

/** Mark the session complete and schedule its case-level review item. */
export async function completeCaseSession(
  params: CompleteCaseParams,
  database: MedTokDB = defaultDb,
): Promise<{ session: CaseSession; item: ReviewItem; review: Review }> {
  const now = params.now ?? Date.now();
  return database.transaction(
    "rw",
    database.caseSessions,
    database.reviewItems,
    database.reviews,
    async () => {
      const session = await database.caseSessions.get(params.sessionId);
      if (!session) throw new Error("找不到病例会话。");
      if (session.status === "completed") {
        throw new Error("该病例会话已经完成。");
      }
      const completed: CaseSession = {
        ...session,
        status: "completed",
        completedAt: now,
        updatedAt: now,
      };
      await database.caseSessions.put(completed);

      const itemId = reviewItemId("case", session.caseId);
      let item = await database.reviewItems.get(itemId);
      if (!item) {
        item = makeNewReviewItem("case", session.caseId, now);
      }
      const wasNew = item.srs.state === 0;
      const schedule = reviewCard(
        item.due,
        item.srs,
        params.rating,
        now,
        params.retention ?? 0.9,
      );
      const nextItem: ReviewItem = {
        ...item,
        due: schedule.due,
        srs: schedule.srs,
        lastShownAt: now,
      };
      const review: Review = {
        id: newId("review"),
        reviewItemId: item.id,
        kind: "case",
        refId: session.caseId,
        at: now,
        rating: params.rating,
        correct: null,
        wasNew,
        elapsedMs: Math.max(0, params.elapsedMs),
        detail: {
          kind: "case",
          sessionId: session.id,
          score: session.score,
          maxScore: session.maxScore,
        },
      };
      await database.reviewItems.put(nextItem);
      await database.reviews.put(review);
      return { session: completed, item: nextItem, review };
    },
  );
}

/** Delete a case, its sessions, review item and review history. */
export async function deleteCase(
  caseId: string,
  database: MedTokDB = defaultDb,
): Promise<void> {
  await database.transaction(
    "rw",
    database.cases,
    database.caseSessions,
    database.reviewItems,
    database.reviews,
    async () => {
      await database.cases.delete(caseId);
      await database.caseSessions.where("caseId").equals(caseId).delete();
      await database.reviewItems.delete(reviewItemId("case", caseId));
      await database.reviews
        .where("refId")
        .equals(caseId)
        .filter((review) => review.kind === "case")
        .delete();
    },
  );
}

/** Create a review item for content that does not have one yet. */
export async function ensureReviewItem(
  kind: ReviewKind,
  refId: string,
  now: number = Date.now(),
  database: MedTokDB = defaultDb,
): Promise<ReviewItem> {
  const id = reviewItemId(kind, refId);
  const existing = await database.reviewItems.get(id);
  if (existing) return existing;
  const item = makeNewReviewItem(kind, refId, now);
  await database.reviewItems.put(item);
  return item;
}
