import { z } from "zod";

/* ------------------------------------------------------------------ */
/* App constants                                                       */
/* ------------------------------------------------------------------ */

export const APP_NAME = "MedTok";
export const APP_VERSION = "0.1.1";
export const DATABASE_NAME = "medtok";
export const BACKUP_SCHEMA_VERSION = 1;
export const CASE_PACK_SCHEMA_VERSION = 1;
export const SEED_VERSION = 1;

export const SETTINGS_KV_KEY = "settings";
export const SEED_MARKER_KV_KEY = "starterSeedVersion";
export const LAST_TAB_KV_KEY = "lastTab";

export const REVIEW_KINDS = ["image", "drill", "case"] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

export const KIND_LABELS: Record<ReviewKind, string> = {
  image: "刷图",
  drill: "判读",
  case: "病例",
};

export const KIND_TAB_LABELS: Record<ReviewKind, string> = {
  image: "刷图",
  drill: "判读",
  case: "病例",
};

export const DIFFICULTY_LABELS: Record<1 | 2 | 3, string> = {
  1: "基础",
  2: "进阶",
  3: "挑战",
};

export const SOURCE_LABELS: Record<"user" | "starter", string> = {
  user: "自建",
  starter: "示例",
};

export const CASE_SOURCE_LABELS: Record<"starter" | "pack", string> = {
  starter: "示例",
  pack: "病例包",
};

export const RATING_LABELS: Record<RatingValue, string> = {
  1: "忘了",
  2: "吃力",
  3: "记得",
  4: "轻松",
};

export const RATING_KEYS: Record<RatingValue, "again" | "hard" | "good" | "easy"> =
  {
    1: "again",
    2: "hard",
    3: "good",
    4: "easy",
  };

export const STATE_LABELS: Record<SrsStateValue, string> = {
  0: "新",
  1: "学习中",
  2: "复习中",
  3: "重学",
};

export const MEDICAL_DISCLAIMER =
  "仅供医学教育，不用于诊断、治疗或患者个体化决策；不能替代临床带教与指南。参考范围因实验室而异，请以所在机构为准。";

export const PRIVACY_NOTICE =
  "不要放入患者可识别信息；临床图片请先脱敏。图片和复习记录只保存在本机，不会上传到任何服务器。";

/* ------------------------------------------------------------------ */
/* Values + SRS                                                        */
/* ------------------------------------------------------------------ */

export type RatingValue = 1 | 2 | 3 | 4;
export type SrsStateValue = 0 | 1 | 2 | 3; // New / Learning / Review / Relearning

export interface FsrsState {
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: SrsStateValue;
  lastReview?: number;
  /** ts-fsrs tracks progress through (re)learning steps on the card. */
  learningSteps?: number;
}

export const ratingSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const srsStateSchema = z.object({
  stability: z.number().finite().nonnegative(),
  difficulty: z.number().finite(),
  elapsedDays: z.number().finite().nonnegative(),
  scheduledDays: z.number().finite().nonnegative(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  state: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
  ]),
  lastReview: z.number().finite().optional(),
  learningSteps: z.number().int().nonnegative().optional(),
});

/* ------------------------------------------------------------------ */
/* Unified review item                                                 */
/* ------------------------------------------------------------------ */

export interface ReviewItem {
  /** `${kind}:${refId}` */
  id: string;
  kind: ReviewKind;
  refId: string;
  due: number;
  srs: FsrsState;
  suspended?: boolean;
  flagged?: boolean;
  createdAt: number;
  lastShownAt?: number;
}

export const reviewKindSchema = z.enum(REVIEW_KINDS);

export const reviewItemSchema = z.object({
  id: z.string().min(1).max(300),
  kind: reviewKindSchema,
  refId: z.string().min(1).max(240),
  due: z.number().finite(),
  srs: srsStateSchema,
  suspended: z.boolean().optional(),
  flagged: z.boolean().optional(),
  createdAt: z.number().finite(),
  lastShownAt: z.number().finite().optional(),
});

export function reviewItemId(kind: ReviewKind, refId: string): string {
  return `${kind}:${refId}`;
}

/* ------------------------------------------------------------------ */
/* Images + occlusion masks                                            */
/* ------------------------------------------------------------------ */

export type ImageSource = "user" | "starter";
export type ImageMime = "image/webp" | "image/jpeg" | "image/png";
export type MaskShape = "rect" | "ellipse";

export interface MedImage {
  id: string;
  blob: Blob;
  mime: ImageMime;
  width: number;
  height: number;
  originalName?: string;
  source: ImageSource;
  /** Required for starter images. */
  license?: string;
  /** Required for starter images. */
  attribution?: string;
  createdAt: number;
}

export type MedImageMeta = Omit<MedImage, "blob">;

export interface MaskRegion {
  id: string;
  shape: MaskShape;
  /** Normalized 0..1 relative to the image. */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  note?: string;
}

export interface ImageCard {
  id: string;
  imageId: string;
  title: string;
  prompt: string;
  masks: MaskRegion[];
  tags: string[];
  difficulty: 1 | 2 | 3;
  source: ImageSource;
  createdAt: number;
  editedAt?: number;
}

export const imageMimeSchema = z.enum(["image/webp", "image/jpeg", "image/png"]);
export const imageSourceSchema = z.enum(["user", "starter"]);
export const maskShapeSchema = z.enum(["rect", "ellipse"]);

export const maskRegionSchema = z
  .object({
    id: z.string().min(1).max(100),
    shape: maskShapeSchema,
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    w: z.number().finite().min(0.005).max(1),
    h: z.number().finite().min(0.005).max(1),
    label: z.string().trim().min(1).max(200),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((mask) => mask.x + mask.w <= 1.0001 && mask.y + mask.h <= 1.0001, {
    message: "遮罩超出图片范围",
  });

export const imageCardSchema = z.object({
  id: z.string().min(1).max(200),
  imageId: z.string().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  prompt: z.string().trim().max(500),
  masks: z.array(maskRegionSchema).min(1).max(30),
  tags: z.array(z.string().trim().min(1).max(60)).max(30),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  source: imageSourceSchema,
  createdAt: z.number().finite(),
  editedAt: z.number().finite().optional(),
});

export const imageMetaSchema = z.object({
  id: z.string().min(1).max(200),
  mime: imageMimeSchema,
  width: z.number().int().positive().max(8192),
  height: z.number().int().positive().max(8192),
  originalName: z.string().max(255).optional(),
  source: imageSourceSchema,
  license: z.string().max(300).optional(),
  attribution: z.string().max(500).optional(),
  createdAt: z.number().finite(),
});

/* ------------------------------------------------------------------ */
/* Drills                                                              */
/* ------------------------------------------------------------------ */

export interface DrillTemplate {
  id: string;
  title: string;
  category: "abg";
  generatorId: string;
  generatorVersion: number;
  level: 1 | 2 | 3;
  tags: string[];
  references: string[];
  reviewedBy?: string;
  reviewedAt?: string;
  version: number;
  enabled: boolean;
}

export interface DrillField {
  label: string;
  value: string;
}

export interface DrillInstance {
  id: string;
  templateId: string;
  generatorVersion: number;
  /** Reproducible random seed (stored in review.detail). */
  seed: string;
  prompt: string;
  fields: DrillField[];
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  references: string[];
}

export const drillTemplateSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(200),
  category: z.literal("abg"),
  generatorId: z.string().min(1).max(200),
  generatorVersion: z.number().int().positive(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  tags: z.array(z.string().max(60)).max(30),
  references: z.array(z.string().max(500)).max(30),
  reviewedBy: z.string().max(200).optional(),
  reviewedAt: z.string().max(100).optional(),
  version: z.number().int().positive(),
  enabled: z.boolean(),
});

export const drillFieldSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.string().min(1).max(160),
});

export const drillInstanceSchema = z
  .object({
    id: z.string().min(1).max(200),
    templateId: z.string().min(1).max(200),
    generatorVersion: z.number().int().positive(),
    seed: z.string().min(1).max(200),
    prompt: z.string().max(1000),
    fields: z.array(drillFieldSchema).min(1).max(30),
    question: z.string().min(1).max(500),
    options: z.array(z.string().min(1).max(300)).length(4),
    answerIndex: z.number().int().min(0).max(3),
    explanation: z.string().min(1).max(10000),
    references: z.array(z.string().max(500)).max(30),
  })
  .refine((instance) => new Set(instance.options).size === instance.options.length, {
    message: "判读选项必须唯一",
  });

/* ------------------------------------------------------------------ */
/* Cases                                                               */
/* ------------------------------------------------------------------ */

export interface CaseChoice {
  id: string;
  label: string;
  /** Target node id. */
  next: string;
  score?: number;
  objectiveId?: string;
  feedback?: string;
}

export interface CaseNode {
  id: string;
  type: "info" | "decision" | "ending";
  title?: string;
  body: string;
  data?: DrillField[];
  choices?: CaseChoice[];
  next?: string;
  explanation?: string;
}

export interface CaseObjective {
  id: string;
  title: string;
}

export interface CaseDef {
  id: string;
  title: string;
  specialty: string;
  difficulty: 1 | 2 | 3;
  tags: string[];
  estimatedMinutes: number;
  version: number;
  author: string;
  reviewedBy?: string;
  reviewedAt?: string;
  references: string[];
  disclaimer: string;
  objectives: CaseObjective[];
  startNodeId: string;
  nodes: CaseNode[];
  maxScore: number;
  source: "starter" | "pack";
  createdAt: number;
  /** Optional one-line presentation fields used on the case cover. */
  chiefComplaint?: string;
  summary?: string;
}

export interface CaseSession {
  id: string;
  caseId: string;
  caseVersion: number;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  status: "in_progress" | "completed" | "abandoned";
  currentNodeId: string;
  path: { nodeId: string; choiceId?: string }[];
  score: number;
  maxScore: number;
  objectiveScores: Record<string, number>;
}

export const caseSourceSchema = z.enum(["starter", "pack"]);

export const caseChoiceSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(500),
  next: z.string().min(1).max(120),
  score: z.number().finite().optional(),
  objectiveId: z.string().max(80).optional(),
  feedback: z.string().max(4000).optional(),
});

export const caseNodeSchema = z.object({
  id: z.string().min(1).max(120),
  type: z.enum(["info", "decision", "ending"]),
  title: z.string().max(200).optional(),
  body: z.string().max(12000),
  data: z.array(drillFieldSchema).max(40).optional(),
  choices: z.array(caseChoiceSchema).max(12).optional(),
  next: z.string().max(120).optional(),
  explanation: z.string().max(8000).optional(),
});

export const caseObjectiveSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(200),
});

const caseDefShape = {
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(200),
  specialty: z.string().min(1).max(80),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  tags: z.array(z.string().max(60)).max(30),
  estimatedMinutes: z.number().finite().positive().max(120),
  version: z.number().int().positive(),
  author: z.string().min(1).max(200),
  reviewedBy: z.string().max(200).optional(),
  reviewedAt: z.string().max(100).optional(),
  references: z.array(z.string().max(500)).max(30),
  disclaimer: z.string().min(1).max(1000),
  objectives: z.array(caseObjectiveSchema).max(20),
  startNodeId: z.string().min(1).max(120),
  nodes: z.array(caseNodeSchema).min(1).max(300),
  maxScore: z.number().finite().nonnegative().max(10000),
  source: caseSourceSchema,
  createdAt: z.number().finite(),
  chiefComplaint: z.string().max(500).optional(),
  summary: z.string().max(1000).optional(),
};

export const caseDefSchema = z.object(caseDefShape);

/** Case files may omit `source`/`createdAt`; they are defaulted on import. */
export const caseDefInputSchema = z.object({
  ...caseDefShape,
  source: caseSourceSchema.optional(),
  createdAt: z.number().finite().optional(),
});

export type CaseDefInput = z.infer<typeof caseDefInputSchema>;

export const casePackSchema = z.object({
  schemaVersion: z.literal(CASE_PACK_SCHEMA_VERSION),
  packId: z.string().min(1).max(200),
  title: z.string().min(1).max(200),
  author: z.string().min(1).max(200),
  license: z.string().max(300).optional(),
  reviewedBy: z.string().max(200).optional(),
  cases: z.array(caseDefInputSchema).min(1).max(200),
});

export const caseSessionPathEntrySchema = z.object({
  nodeId: z.string().min(1).max(120),
  choiceId: z.string().max(80).optional(),
});

export const caseSessionSchema = z.object({
  id: z.string().min(1).max(200),
  caseId: z.string().min(1).max(200),
  caseVersion: z.number().int().positive(),
  startedAt: z.number().finite(),
  updatedAt: z.number().finite(),
  completedAt: z.number().finite().optional(),
  status: z.enum(["in_progress", "completed", "abandoned"]),
  currentNodeId: z.string().min(1).max(120),
  path: z.array(caseSessionPathEntrySchema).max(500),
  score: z.number().finite(),
  maxScore: z.number().finite().nonnegative(),
  objectiveScores: z.record(z.string(), z.number().finite()),
});

/* ------------------------------------------------------------------ */
/* Review history                                                      */
/* ------------------------------------------------------------------ */

export type ReviewDetail =
  | { kind: "image"; revealedMaskIds: string[]; totalMasks: number }
  | {
      kind: "drill";
      templateId: string;
      seed: string;
      generatorVersion: number;
      prompt: string;
      fields: DrillField[];
      question: string;
      options: string[];
      selectedIndex: number;
      answerIndex: number;
      explanation: string;
    }
  | { kind: "case"; sessionId: string; score: number; maxScore: number };

export interface Review {
  id: string;
  reviewItemId: string;
  kind: ReviewKind;
  refId: string;
  at: number;
  rating: RatingValue;
  /** image: null; drill: auto; case: null (score lives in detail) */
  correct: boolean | null;
  wasNew: boolean;
  elapsedMs: number;
  detail?: ReviewDetail;
}

export const reviewDetailSchema = z.union([
  z.object({
    kind: z.literal("image"),
    revealedMaskIds: z.array(z.string().max(100)).max(30),
    totalMasks: z.number().int().min(0).max(30),
  }),
  z.object({
    kind: z.literal("drill"),
    templateId: z.string().max(200),
    seed: z.string().max(200),
    generatorVersion: z.number().int().positive(),
    prompt: z.string().max(1000),
    fields: z.array(drillFieldSchema).max(30),
    question: z.string().max(500),
    options: z.array(z.string().max(300)).length(4),
    selectedIndex: z.number().int().min(0).max(3),
    answerIndex: z.number().int().min(0).max(3),
    explanation: z.string().max(10000),
  }),
  z.object({
    kind: z.literal("case"),
    sessionId: z.string().max(200),
    score: z.number().finite(),
    maxScore: z.number().finite().nonnegative(),
  }),
]);

export const reviewSchema = z.object({
  id: z.string().min(1).max(200),
  reviewItemId: z.string().min(1).max(300),
  kind: reviewKindSchema,
  refId: z.string().min(1).max(240),
  at: z.number().finite(),
  rating: ratingSchema,
  correct: z.boolean().nullable(),
  wasNew: z.boolean(),
  elapsedMs: z.number().finite().nonnegative(),
  detail: reviewDetailSchema.optional(),
});

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export interface Settings {
  /** Daily new-card limits per module. */
  dailyNew: Record<ReviewKind, number>;
  defaultTab: ReviewKind;
  imageMaxEdge: number;
  imageQuality: number;
  fsrsRetention: number;
  onboardingDone: boolean;
  showIntervals: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  dailyNew: { image: 20, drill: 8, case: 1 },
  defaultTab: "image",
  imageMaxEdge: 2048,
  imageQuality: 0.85,
  fsrsRetention: 0.9,
  onboardingDone: false,
  showIntervals: true,
};

export const settingsSchema = z.object({
  dailyNew: z.object({
    image: z.number().int().min(0).max(50),
    drill: z.number().int().min(0).max(50),
    case: z.number().int().min(0).max(50),
  }),
  defaultTab: reviewKindSchema,
  imageMaxEdge: z.number().int().min(512).max(4096),
  imageQuality: z.number().min(0.5).max(0.95),
  fsrsRetention: z.number().min(0.8).max(0.97),
  onboardingDone: z.boolean(),
  showIntervals: z.boolean(),
});

/* ------------------------------------------------------------------ */
/* KV + backup                                                         */
/* ------------------------------------------------------------------ */

export interface KVRecord {
  key: string;
  value: unknown;
}

export const backupManifestSchema = z.object({
  app: z.literal(APP_NAME),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  appVersion: z.string().max(50).optional(),
  exportedAt: z.string().max(100),
});

export type BackupManifest = z.infer<typeof backupManifestSchema>;

export const backupDataSchema = z.object({
  reviewItems: z.array(reviewItemSchema).max(100000),
  images: z.array(imageMetaSchema).max(20000),
  imageCards: z.array(imageCardSchema).max(50000),
  drillTemplates: z.array(drillTemplateSchema).max(1000),
  cases: z.array(caseDefSchema).max(2000),
  reviews: z.array(reviewSchema).max(500000),
  caseSessions: z.array(caseSessionSchema).max(200000),
  settings: settingsSchema.optional(),
});

export type BackupData = z.infer<typeof backupDataSchema>;

/* ------------------------------------------------------------------ */
/* Guards                                                              */
/* ------------------------------------------------------------------ */

export function isRatingValue(value: unknown): value is RatingValue {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function clampDifficulty(value: number): 1 | 2 | 3 {
  if (value <= 1) return 1;
  if (value >= 3) return 3;
  return 2;
}

export function formatPercent(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}
