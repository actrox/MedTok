import type {
  CaseDef,
  DrillTemplate,
  ImageCard,
  Review,
  ReviewItem,
  ReviewKind,
  Settings,
} from "./schema";
import { computeStreak, dayKey, startOfDay, DAY_MS } from "./time";

export interface KindStat {
  kind: ReviewKind;
  due: number;
  newAvailable: number;
  newIntroducedToday: number;
  reviewedToday: number;
  planned: number;
  totalReviews: number;
  recallRate: number | null;
}

export interface TagWeakness {
  label: string;
  reviews: number;
  weak: number;
  weakRate: number;
}

export interface SpecialtyWeakness {
  specialty: string;
  sessions: number;
  averageScore: number | null;
}

export interface ForecastDay {
  dayKey: string;
  date: number;
  label: string;
  count: number;
  overdue?: boolean;
}

export interface StatsSnapshot {
  today: {
    reviewed: number;
    reviewedByKind: Record<ReviewKind, number>;
    due: number;
    newAvailable: number;
    newIntroduced: number;
    planned: number;
    streak: number;
    recallRate: number | null;
    drillAccuracy: number | null;
    imageRecallRate: number | null;
    caseAverage: number | null;
  };
  byKind: KindStat[];
  forecast: ForecastDay[];
  tagWeakness: TagWeakness[];
  specialtyWeakness: SpecialtyWeakness[];
  totals: {
    reviews: number;
    imageCards: number;
    enabledDrills: number;
    cases: number;
    suspended: number;
    flagged: number;
  };
}

export interface StatsInput {
  reviewItems: ReviewItem[];
  reviews: Review[];
  imageCards: ImageCard[];
  drillTemplates: DrillTemplate[];
  cases: CaseDef[];
  settings: Pick<Settings, "dailyNew">;
  now: number;
}

function rate(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function isWeakReview(review: Review): boolean {
  if (review.rating <= 2) return true;
  if (review.correct === false) return true;
  if (review.kind === "case" && review.detail?.kind === "case") {
    const { score, maxScore } = review.detail;
    if (maxScore > 0 && score / maxScore < 0.8) return true;
  }
  return false;
}

function caseScoreRatio(review: Review): number | null {
  if (review.kind === "case" && review.detail?.kind === "case") {
    const { score, maxScore } = review.detail;
    return maxScore > 0 ? score / maxScore : null;
  }
  return null;
}

export function computeStats(input: StatsInput): StatsSnapshot {
  const { reviewItems, reviews, imageCards, drillTemplates, cases, settings, now } =
    input;
  const todayStart = startOfDay(now);
  const activeItems = reviewItems.filter(
    (item) => !item.suspended && !item.flagged,
  );

  const itemById = new Map(reviewItems.map((item) => [item.id, item]));
  const cardById = new Map(imageCards.map((card) => [card.id, card]));
  const templateById = new Map(drillTemplates.map((template) => [template.id, template]));
  const caseById = new Map(cases.map((caseDef) => [caseDef.id, caseDef]));

  const todayReviews = reviews.filter((review) => review.at >= todayStart);
  const newIntroducedByKind: Record<ReviewKind, number> = {
    image: 0,
    drill: 0,
    case: 0,
  };
  const reviewedByKind: Record<ReviewKind, number> = {
    image: 0,
    drill: 0,
    case: 0,
  };
  for (const review of todayReviews) {
    reviewedByKind[review.kind] += 1;
    if (review.wasNew) newIntroducedByKind[review.kind] += 1;
  }

  const byKind: KindStat[] = (["image", "drill", "case"] as ReviewKind[]).map(
    (kind) => {
      const items = activeItems.filter((item) => item.kind === kind);
      const due = items.filter(
        (item) => item.srs.state !== 0 && item.due <= now,
      ).length;
      const newAvailable = items.filter((item) => item.srs.state === 0).length;
      const remaining = Math.max(
        0,
        settings.dailyNew[kind] - newIntroducedByKind[kind],
      );
      const kindReviews = reviews.filter((review) => review.kind === kind);
      return {
        kind,
        due,
        newAvailable,
        newIntroducedToday: newIntroducedByKind[kind],
        reviewedToday: reviewedByKind[kind],
        planned: due + Math.min(newAvailable, remaining),
        totalReviews: kindReviews.length,
        recallRate: rate(
          kindReviews.filter((review) => review.rating >= 3).length,
          kindReviews.length,
        ),
      };
    },
  );

  const recallRate = rate(
    reviews.filter((review) => review.rating >= 3).length,
    reviews.length,
  );
  const drillReviews = reviews.filter(
    (review) => review.kind === "drill" && review.correct !== null,
  );
  const drillAccuracy = rate(
    drillReviews.filter((review) => review.correct === true).length,
    drillReviews.length,
  );
  const imageReviews = reviews.filter((review) => review.kind === "image");
  const imageRecallRate = rate(
    imageReviews.filter((review) => review.rating >= 3).length,
    imageReviews.length,
  );
  const caseRatios = reviews
    .map(caseScoreRatio)
    .filter((value): value is number => value !== null);
  const caseAverage =
    caseRatios.length > 0
      ? caseRatios.reduce((sum, value) => sum + value, 0) / caseRatios.length
      : null;

  // Forecast: overdue counts in "today"; then the next six days.
  const forecast: ForecastDay[] = [];
  const todayKey = dayKey(now);
  for (let offset = 0; offset < 7; offset += 1) {
    const start = startOfDay(now) + offset * DAY_MS;
    forecast.push({
      dayKey: dayKey(start),
      date: start,
      label: offset === 0 ? "今天" : offset === 1 ? "明天" : `${new Date(start).getMonth() + 1}/${new Date(start).getDate()}`,
      count: 0,
    });
  }
  const forecastByKey = new Map(forecast.map((day) => [day.dayKey, day]));
  for (const item of activeItems) {
    if (item.srs.state === 0 || item.suspended || item.flagged) continue;
    let day = dayKey(item.due);
    if (item.due <= now || dayKey(item.due) < todayKey) day = todayKey;
    const bucket = forecastByKey.get(day);
    if (bucket) bucket.count += 1;
  }

  // Weakness by tags across the three modules.
  const tagTotals = new Map<string, { reviews: number; weak: number }>();
  for (const review of reviews) {
    let tags: string[] = [];
    if (review.kind === "image") {
      tags = cardById.get(review.refId)?.tags ?? [];
    } else if (review.kind === "drill") {
      tags = templateById.get(review.refId)?.tags ?? [];
    } else if (review.kind === "case") {
      const caseDef = caseById.get(review.refId);
      tags = caseDef ? [...caseDef.tags, caseDef.specialty] : [];
    }
    const weak = isWeakReview(review) ? 1 : 0;
    for (const tag of new Set(tags)) {
      const current = tagTotals.get(tag) ?? { reviews: 0, weak: 0 };
      current.reviews += 1;
      current.weak += weak;
      tagTotals.set(tag, current);
    }
  }
  const tagWeakness: TagWeakness[] = Array.from(tagTotals.entries())
    .map(([label, value]) => ({
      label,
      reviews: value.reviews,
      weak: value.weak,
      weakRate: rate(value.weak, value.reviews) ?? 0,
    }))
    .filter((entry) => entry.reviews >= 2 && entry.weak > 0)
    .sort((a, b) => b.weakRate - a.weakRate || b.reviews - a.reviews)
    .slice(0, 8);

  const specialtyTotals = new Map<string, { scores: number[] }>();
  for (const review of reviews) {
    if (review.kind !== "case") continue;
    const ratio = caseScoreRatio(review);
    const specialty = caseById.get(review.refId)?.specialty;
    if (ratio === null || !specialty) continue;
    const current = specialtyTotals.get(specialty) ?? { scores: [] };
    current.scores.push(ratio);
    specialtyTotals.set(specialty, current);
  }
  const specialtyWeakness: SpecialtyWeakness[] = Array.from(
    specialtyTotals.entries(),
  )
    .map(([specialty, value]) => ({
      specialty,
      sessions: value.scores.length,
      averageScore:
        value.scores.reduce((sum, value) => sum + value, 0) /
        value.scores.length,
    }))
    .sort((a, b) => (a.averageScore ?? 1) - (b.averageScore ?? 1))
    .slice(0, 8);

  const planned = byKind.reduce((sum, stat) => sum + stat.planned, 0);
  const due = byKind.reduce((sum, stat) => sum + stat.due, 0);
  const newAvailable = byKind.reduce((sum, stat) => sum + stat.newAvailable, 0);
  const newIntroduced = byKind.reduce(
    (sum, stat) => sum + stat.newIntroducedToday,
    0,
  );

  void itemById;

  return {
    today: {
      reviewed: todayReviews.length,
      reviewedByKind,
      due,
      newAvailable,
      newIntroduced,
      planned,
      streak: computeStreak(
        reviews.map((review) => review.at),
        now,
      ),
      recallRate,
      drillAccuracy,
      imageRecallRate,
      caseAverage,
    },
    byKind,
    forecast,
    tagWeakness,
    specialtyWeakness,
    totals: {
      reviews: reviews.length,
      imageCards: imageCards.length,
      enabledDrills: drillTemplates.filter((template) => template.enabled).length,
      cases: cases.length,
      suspended: reviewItems.filter((item) => item.suspended).length,
      flagged: reviewItems.filter((item) => item.flagged).length,
    },
  };
}
