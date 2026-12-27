import { rngFromString } from "./random";
import type { Review, ReviewItem, ReviewKind } from "./schema";
import { dayKey, startOfDay } from "./time";

export interface QueueOptions {
  kind: ReviewKind;
  items: ReviewItem[];
  now: number;
  /** Number of new items of this kind already introduced today. */
  newIntroducedToday: number;
  dailyNewLimit: number;
  /** IDs removed from this browser session (skip does not touch FSRS). */
  skippedIds?: Iterable<string>;
  /** Optional whitelist of refIds, e.g. enabled drill templates. */
  allowedRefIds?: Iterable<string>;
  /** Freshly created items to promote to the front of the new-card section. */
  priorityItemIds?: Iterable<string>;
}

export interface QueueResult {
  /** Due items (due ascending) + new items (limited by today's budget). */
  queue: ReviewItem[];
  due: ReviewItem[];
  newCards: ReviewItem[];
  dueCount: number;
  /** Eligible new items before the daily limit. */
  newAvailableCount: number;
  newRemaining: number;
}

export function isDueItem(item: ReviewItem, now: number): boolean {
  return item.srs.state !== 0 && item.due <= now;
}

export function isNewItem(item: ReviewItem): boolean {
  return item.srs.state === 0;
}

export function countNewIntroducedToday(
  reviews: Review[],
  kind: ReviewKind,
  now: number,
): number {
  const start = startOfDay(now);
  let count = 0;
  for (const review of reviews) {
    if (review.kind !== kind) continue;
    if (review.at >= start && review.wasNew) count += 1;
  }
  return count;
}

function byDueThenCreated(a: ReviewItem, b: ReviewItem): number {
  if (a.due !== b.due) return a.due - b.due;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id.localeCompare(b.id);
}

function seededShuffle<T>(items: T[], seed: string): T[] {
  const random = rngFromString(seed);
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Build today's study queue for one module.
 * - due (state !== New && due <= now) first, due ascending
 * - new items after, shuffled deterministically per day, capped by the
 *   remaining daily new-card budget
 * - suspended, flagged and skipped items never enter the queue
 */
export function buildQueue(options: QueueOptions): QueueResult {
  const {
    kind,
    items,
    now,
    newIntroducedToday,
    dailyNewLimit,
    skippedIds,
    allowedRefIds,
    priorityItemIds,
  } = options;

  const skipped = new Set(skippedIds ?? []);
  const allowed = allowedRefIds ? new Set(allowedRefIds) : null;
  const priority = new Set(priorityItemIds ?? []);

  const filtered = items.filter(
    (item) =>
      item.kind === kind &&
      !item.suspended &&
      !item.flagged &&
      !skipped.has(item.id) &&
      (!allowed || allowed.has(item.refId)),
  );

  const dueAll = filtered.filter((item) => isDueItem(item, now)).sort(byDueThenCreated);
  const newAll = filtered.filter((item) => isNewItem(item));

  const shuffledNew = seededShuffle(
    newAll.slice().sort((a, b) => {
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id.localeCompare(b.id);
    }),
    `${dayKey(now)}:${kind}`,
  );
  const priorityNew = shuffledNew
    .filter((item) => priority.has(item.id))
    .sort((a, b) => b.createdAt - a.createdAt);
  const restNew = shuffledNew.filter((item) => !priority.has(item.id));
  const newEligible = [...priorityNew, ...restNew];

  const newRemaining = Math.max(0, Math.floor(dailyNewLimit) - newIntroducedToday);
  const newCards = newEligible.slice(0, newRemaining);

  return {
    queue: [...dueAll, ...newCards],
    due: dueAll,
    newCards,
    dueCount: dueAll.length,
    newAvailableCount: newEligible.length,
    newRemaining,
  };
}

export function queueSummary(
  items: ReviewItem[],
  kind: ReviewKind,
  now: number,
  options: {
    newIntroducedToday: number;
    dailyNewLimit: number;
    skippedIds?: Iterable<string>;
    allowedRefIds?: Iterable<string>;
    priorityItemIds?: Iterable<string>;
  },
): { dueCount: number; newCount: number; total: number } {
  const result = buildQueue({
    kind,
    items,
    now,
    newIntroducedToday: options.newIntroducedToday,
    dailyNewLimit: options.dailyNewLimit,
    skippedIds: options.skippedIds,
    allowedRefIds: options.allowedRefIds,
    priorityItemIds: options.priorityItemIds,
  });
  return {
    dueCount: result.dueCount,
    newCount: result.newCards.length,
    total: result.queue.length,
  };
}
