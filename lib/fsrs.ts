import {
  createEmptyCard,
  fsrs,
  Rating,
  type Card as FsrsCard,
  type Grade,
} from "ts-fsrs";
import {
  RATING_KEYS,
  type FsrsState,
  type RatingValue,
  type ReviewItem,
  type SrsStateValue,
} from "./schema";

export const DAY_MS = 86_400_000;

const GRADE_BY_RATING: Record<RatingValue, Rating> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

/**
 * One shared scheduler. Fuzz is disabled so the interval preview on each
 * rating button is exactly the interval that will be scheduled.
 */
const schedulerCache = new Map<number, ReturnType<typeof fsrs>>();

function schedulerFor(retention: number) {
  const key = Number(retention.toFixed(3));
  let scheduler = schedulerCache.get(key);
  if (!scheduler) {
    scheduler = fsrs({ enable_fuzz: false, request_retention: key });
    schedulerCache.set(key, scheduler);
  }
  return scheduler;
}

export interface ScheduleResult {
  due: number;
  srs: FsrsState;
}

function toFsrsCard(state: FsrsState, due: number): FsrsCard {
  return {
    due: new Date(due),
    stability: state.stability,
    difficulty: state.difficulty,
    scheduled_days: state.scheduledDays,
    learning_steps: state.learningSteps ?? 0,
    reps: state.reps,
    lapses: state.lapses,
    state: state.state,
    last_review:
      state.lastReview === undefined ? undefined : new Date(state.lastReview),
  };
}

function fromFsrsCard(card: FsrsCard, now: number): ScheduleResult {
  return {
    due: card.due.getTime(),
    srs: {
      stability: card.stability,
      difficulty: card.difficulty,
      elapsedDays: card.last_review
        ? Math.max(0, Math.floor((now - card.last_review.getTime()) / DAY_MS))
        : 0,
      scheduledDays: card.scheduled_days,
      reps: card.reps,
      lapses: card.lapses,
      state: card.state as SrsStateValue,
      lastReview: card.last_review?.getTime(),
      learningSteps: card.learning_steps,
    },
  };
}

export function emptySrs(now: number = Date.now()): ScheduleResult {
  const card = createEmptyCard(new Date(now));
  return {
    due: card.due.getTime(),
    srs: {
      stability: card.stability,
      difficulty: card.difficulty,
      elapsedDays: 0,
      scheduledDays: card.scheduled_days,
      reps: card.reps,
      lapses: card.lapses,
      state: card.state as SrsStateValue,
      lastReview: undefined,
      learningSteps: card.learning_steps,
    },
  };
}

export function createNewCardSchedule(now: number = Date.now()): ScheduleResult {
  return emptySrs(now);
}

/** Apply one self-rating and return the next due timestamp + FSRS state. */
export function reviewCard(
  due: number,
  srs: FsrsState,
  rating: RatingValue,
  now: number = Date.now(),
  retention = 0.9,
): ScheduleResult {
  const record = schedulerFor(retention).repeat(toFsrsCard(srs, due), new Date(now));
  return fromFsrsCard(
    record[GRADE_BY_RATING[rating] as Grade].card,
    now,
  );
}

export interface RatingPreview {
  due: number;
  label: string;
  state: SrsStateValue;
}

/** Interval preview for the four rating buttons. */
export function previewIntervals(
  item: Pick<ReviewItem, "due" | "srs">,
  now: number = Date.now(),
  retention = 0.9,
): Record<RatingValue, RatingPreview> {
  const record = schedulerFor(retention).repeat(
    toFsrsCard(item.srs, item.due),
    new Date(now),
  );
  const result = {} as Record<RatingValue, RatingPreview>;
  (Object.keys(GRADE_BY_RATING) as unknown as RatingValue[]).forEach((rating) => {
    const card = record[GRADE_BY_RATING[rating] as Grade].card;
    result[rating] = {
      due: card.due.getTime(),
      label: formatInterval(card.due.getTime() - now),
      state: card.state as SrsStateValue,
    };
  });
  return result;
}

export function formatInterval(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const minutes = ms / 60_000;
  if (minutes < 1) return "马上";
  if (minutes < 60) return `${Math.round(minutes)} 分钟`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} 小时`;
  const days = hours / 24;
  if (days < 30) return `${Math.round(days)} 天`;
  const months = days / 30.4375;
  if (months < 12) return `${Math.max(1, Math.round(months))} 个月`;
  return `${(days / 365).toFixed(1)} 年`;
}

export function formatDue(due: number, now: number = Date.now()): string {
  if (due <= now) return "现在";
  return formatInterval(due - now);
}

export function ratingPreviewLabel(rating: RatingValue): string {
  return RATING_KEYS[rating];
}
