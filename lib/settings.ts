import { db as defaultDb, type MedTokDB } from "./db";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KV_KEY,
  LAST_TAB_KV_KEY,
  REVIEW_KINDS,
  settingsSchema,
  type ReviewKind,
  type Settings,
} from "./schema";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Merge unknown stored/imported settings with defaults, then validate. Invalid
 * or unknown values never leak into the app.
 */
export function normalizeSettings(value: unknown): Settings {
  const raw = isRecord(value) ? value : {};
  const rawDaily = isRecord(raw.dailyNew) ? raw.dailyNew : {};
  const candidate = {
    ...DEFAULT_SETTINGS,
    ...raw,
    dailyNew: { ...DEFAULT_SETTINGS.dailyNew, ...rawDaily },
    defaultTab: REVIEW_KINDS.includes(raw.defaultTab as ReviewKind)
      ? (raw.defaultTab as ReviewKind)
      : DEFAULT_SETTINGS.defaultTab,
    onboardingDone:
      typeof raw.onboardingDone === "boolean"
        ? raw.onboardingDone
        : DEFAULT_SETTINGS.onboardingDone,
    showIntervals:
      typeof raw.showIntervals === "boolean"
        ? raw.showIntervals
        : DEFAULT_SETTINGS.showIntervals,
  };
  const parsed = settingsSchema.safeParse(candidate);
  if (!parsed.success) {
    // Merge field-by-field so one bad value does not discard every setting.
    const merged: Settings = {
      ...DEFAULT_SETTINGS,
      ...candidate,
      dailyNew: { ...DEFAULT_SETTINGS.dailyNew },
    };
    for (const kind of REVIEW_KINDS) {
      const limit = candidate.dailyNew[kind];
      if (typeof limit === "number" && Number.isFinite(limit)) {
        merged.dailyNew[kind] = Math.max(0, Math.min(50, Math.round(limit)));
      }
    }
    if (
      !REVIEW_KINDS.includes(candidate.defaultTab as ReviewKind)
    ) {
      merged.defaultTab = DEFAULT_SETTINGS.defaultTab;
    }
    if (typeof candidate.imageMaxEdge === "number") {
      merged.imageMaxEdge = Math.max(
        512,
        Math.min(4096, Math.round(candidate.imageMaxEdge)),
      );
    } else {
      merged.imageMaxEdge = DEFAULT_SETTINGS.imageMaxEdge;
    }
    if (typeof candidate.imageQuality === "number") {
      merged.imageQuality = Math.max(0.5, Math.min(0.95, candidate.imageQuality));
    } else {
      merged.imageQuality = DEFAULT_SETTINGS.imageQuality;
    }
    if (typeof candidate.fsrsRetention === "number") {
      merged.fsrsRetention = Math.max(
        0.8,
        Math.min(0.97, candidate.fsrsRetention),
      );
    } else {
      merged.fsrsRetention = DEFAULT_SETTINGS.fsrsRetention;
    }
    merged.onboardingDone = Boolean(candidate.onboardingDone);
    merged.showIntervals = Boolean(candidate.showIntervals);
    const retry = settingsSchema.safeParse(merged);
    return retry.success ? retry.data : DEFAULT_SETTINGS;
  }
  return parsed.data;
}

export async function readSettings(
  database: MedTokDB = defaultDb,
): Promise<Settings> {
  const record = await database.kv.get(SETTINGS_KV_KEY);
  return normalizeSettings(record?.value);
}

export async function saveSettings(
  settings: Settings,
  database: MedTokDB = defaultDb,
): Promise<Settings> {
  const normalized = normalizeSettings(settings);
  await database.kv.put({ key: SETTINGS_KV_KEY, value: normalized });
  return normalized;
}

export function isValidTab(value: unknown): value is ReviewKind {
  return REVIEW_KINDS.includes(value as ReviewKind);
}

export async function readLastTab(
  database: MedTokDB = defaultDb,
): Promise<ReviewKind | null> {
  const record = await database.kv.get(LAST_TAB_KV_KEY);
  return isValidTab(record?.value) ? record.value : null;
}

export async function saveLastTab(
  tab: ReviewKind,
  database: MedTokDB = defaultDb,
): Promise<void> {
  await database.kv.put({ key: LAST_TAB_KV_KEY, value: tab });
}
