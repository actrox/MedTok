import { db as defaultDb, type MedTokDB } from "./../db";
import { ensureDrillTemplates } from "./seed";
import {
  DEFAULT_SETTINGS,
  LAST_TAB_KV_KEY,
  SEED_MARKER_KV_KEY,
  SEED_VERSION,
  SETTINGS_KV_KEY,
} from "../schema";

/**
 * Remove all local learning content and history but keep the app usable:
 * built-in drill template definitions are re-registered and default settings
 * (onboarding already done) are written. Starter content can be restored from
 * Settings. The seed marker prevents an automatic re-import on next launch.
 */
export async function clearAllData(
  database: MedTokDB = defaultDb,
): Promise<void> {
  await database.transaction(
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
      await database.reviewItems.clear();
      await database.images.clear();
      await database.imageCards.clear();
      await database.drillTemplates.clear();
      await database.cases.clear();
      await database.reviews.clear();
      await database.caseSessions.clear();
      await database.kv.clear();
    },
  );
  await ensureDrillTemplates(database);
  await database.kv.bulkPut([
    {
      key: SETTINGS_KV_KEY,
      value: { ...DEFAULT_SETTINGS, onboardingDone: true },
    },
    { key: SEED_MARKER_KV_KEY, value: SEED_VERSION },
    { key: LAST_TAB_KV_KEY, value: "image" },
  ]);
}
