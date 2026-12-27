import Dexie, { type Table } from "dexie";
import {
  DATABASE_NAME,
  type CaseDef,
  type CaseSession,
  type DrillTemplate,
  type ImageCard,
  type KVRecord,
  type MedImage,
  type Review,
  type ReviewItem,
} from "./schema";

export class MedTokDB extends Dexie {
  reviewItems!: Table<ReviewItem, string>;
  images!: Table<MedImage, string>;
  imageCards!: Table<ImageCard, string>;
  drillTemplates!: Table<DrillTemplate, string>;
  cases!: Table<CaseDef, string>;
  reviews!: Table<Review, string>;
  caseSessions!: Table<CaseSession, string>;
  kv!: Table<KVRecord, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      reviewItems: "id, kind, refId, due, suspended, flagged, createdAt",
      images: "id, createdAt, source",
      imageCards: "id, imageId, createdAt, source",
      drillTemplates: "id, category, generatorId, enabled",
      cases: "id, specialty, createdAt, source",
      reviews: "id, reviewItemId, kind, refId, at",
      caseSessions: "id, caseId, status, startedAt",
      kv: "key",
    });
  }
}

export const db = new MedTokDB();
