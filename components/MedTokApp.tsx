"use client";

import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useLiveQuery } from "dexie-react-hooks";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BackupError,
  exportBackup,
  importBackup,
  parseBackupFile,
  type BackupImportMode,
  type BackupImportResult,
} from "@/lib/data/backup";
import { CasePackError, emptyCasePackTemplate, importCasePack } from "@/lib/cases/pack";
import { clearAllData } from "@/lib/data/clear";
import { ensureBoot, seedStarter } from "@/lib/data/seed";
import { db } from "@/lib/db";
import {
  beginCaseSession,
  createImageCard,
  deleteCase,
  deleteImageCard,
  rateReviewItem,
  setDrillTemplateEnabled,
  toggleReviewItemFlagged,
  toggleReviewItemSuspended,
  updateImageCard,
  type RateReviewParams,
} from "@/lib/db-actions";
import { saveBlob } from "@/lib/download";
import {
  compressImage,
  ImageProcessingError,
  validateImageFile,
} from "@/lib/image";
import { newId } from "@/lib/ids";
import {
  buildQueue,
  countNewIntroducedToday,
  type QueueResult,
} from "@/lib/queue";
import {
  KIND_LABELS,
  KIND_TAB_LABELS,
  PRIVACY_NOTICE,
  REVIEW_KINDS,
  SEED_MARKER_KV_KEY,
  SEED_VERSION,
  isRatingValue,
  type CaseDef,
  type CaseSession,
  type DrillTemplate,
  type ImageCard,
  type MaskRegion,
  type MedImage,
  type RatingValue,
  type ReviewDetail,
  type ReviewItem,
  type ReviewKind,
} from "@/lib/schema";
import {
  isValidTab,
  readLastTab,
  readSettings,
  saveLastTab,
} from "@/lib/settings";
import { computeStats } from "@/lib/stats";
import { hasOpenModalLayer } from "@/lib/useModalLayer";
import { useSettings } from "@/lib/useSettings";
import { useToast } from "@/lib/useToast";
import { BootScreen } from "./BootScreen";
import { CaseCoverCard } from "./CaseCoverCard";
import { CasePlayer } from "./CasePlayer";
import { ConfirmDialog } from "./ConfirmDialog";
import { DrillFeedCard } from "./DrillFeedCard";
import { FeedDeck, type FeedDeckHandle } from "./FeedDeck";
import { ImageViewer } from "./ImageViewer";
import { LibrarySheet } from "./LibrarySheet";
import { MaskEditor } from "./MaskEditor";
import { MaskFeedCard } from "./MaskFeedCard";
import { Onboarding } from "./Onboarding";
import { SettingsSheet } from "./SettingsSheet";
import { StatsSheet } from "./StatsSheet";
import { Toast } from "./Toast";
import {
  IconCase,
  IconCheck,
  IconDrill,
  IconImagePlus,
  IconLibrary,
  IconPlus,
  IconSettings,
  IconStats,
  LogoMark,
} from "./icons";

type SheetView = "library" | "stats" | "settings";
type EditorState = { image: MedImage; card?: ImageCard };
type ViewerState = { image: MedImage; title: string };
type CasePlayerState = { caseDef: CaseDef; session: CaseSession };
type FocusItem = { kind: ReviewKind; id: string };

interface ConfirmRequest {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  testId?: string;
  onConfirm: () => void | Promise<void>;
}

const EMPTY_REVIEW_ITEMS: ReviewItem[] = [];
const EMPTY_IMAGES: MedImage[] = [];
const EMPTY_IMAGE_CARDS: ImageCard[] = [];
const EMPTY_DRILL_TEMPLATES: DrillTemplate[] = [];
const EMPTY_CASES: CaseDef[] = [];
const EMPTY_REVIEWS = [] as Parameters<typeof computeStats>[0]["reviews"];
const EMPTY_CASE_SESSIONS: CaseSession[] = [];

function emptyKindSet(): Record<ReviewKind, Set<string>> {
  return { image: new Set(), drill: new Set(), case: new Set() };
}

function emptyKindIndex(): Record<ReviewKind, number> {
  return { image: 0, drill: 0, case: 0 };
}

function errorText(caught: unknown, fallback = "操作失败，请稍后重试。"): string {
  if (caught instanceof BackupError) {
    return `${caught.message}${caught.issues[0] ? ` ${caught.issues[0]}` : ""}`;
  }
  if (caught instanceof CasePackError) {
    return `${caught.message}${caught.issues[0] ? ` ${caught.issues[0]}` : ""}`;
  }
  if (caught instanceof ImageProcessingError) return caught.message;
  if (caught instanceof Error) return caught.message || fallback;
  return fallback;
}

function backupSummary(result: BackupImportResult): string {
  const parts: string[] = [];
  if (result.imagesAdded) parts.push(`图片 +${result.imagesAdded}`);
  if (result.cardsAdded) parts.push(`图片卡 +${result.cardsAdded}`);
  if (result.casesAdded) parts.push(`病例 +${result.casesAdded}`);
  if (result.templatesAdded) parts.push(`判读模板 +${result.templatesAdded}`);
  if (result.reviewsAdded) parts.push(`记录 +${result.reviewsAdded}`);
  if (result.rebuiltReviewItems) parts.push(`补建复习项 ${result.rebuiltReviewItems}`);
  const invalid =
    result.invalidCards +
    result.invalidCases +
    result.invalidReviewItems +
    result.invalidReviews +
    result.invalidSessions;
  if (invalid) parts.push(`跳过无效条目 ${invalid}`);
  if (parts.length === 0) return "导入完成：没有新增内容（已存在项目已保留）。";
  return `导入完成：${parts.join("，")}。`;
}

interface EndViewProps {
  kind: ReviewKind;
  hasContent: boolean;
  joined: boolean;
  stat: ReturnType<typeof computeStats>["byKind"][number];
  queue: QueueResult;
  onNewImage: (source: "library" | "camera") => void;
  onOpenLibrary: () => void;
  onOpenSettings: () => void;
  onImportCasePack: () => void;
}

function EndView({
  kind,
  hasContent,
  joined,
  stat,
  queue,
  onNewImage,
  onOpenLibrary,
  onOpenSettings,
  onImportCasePack,
}: EndViewProps) {
  const label = KIND_LABELS[kind];
  const unit = kind === "image" ? "张" : kind === "drill" ? "题" : "个";

  const copy = !hasContent
    ? kind === "image"
      ? {
          eyebrow: "START WITH A PICTURE",
          title: "还没有图片卡",
          body: "从相册或相机导入一张图片，画上遮罩和答案标签，首张卡会立即进入本次刷图流。",
        }
      : kind === "case"
        ? {
            eyebrow: "NO CASES YET",
            title: "还没有病例",
            body: "导入一个病例包，或在设置里恢复示例内容。病例为虚构教学病例，不用于临床决策。",
          }
        : {
            eyebrow: "NO DRILL TEMPLATES",
            title: "判读模板还没注册",
            body: "内置模板应由应用启动时注册。可以到设置里恢复示例内容，或重新启动应用。",
          }
    : !joined
      ? {
          eyebrow: `${label.toUpperCase()} NOT JOINED`,
          title: "判读模板还没有加入学习",
          body: "到卡库里启用一个或多个判读模板，ABG 题目就会进入复习队列。",
        }
      : queue.newRemaining === 0 && queue.newAvailableCount > 0
        ? {
            eyebrow: "DAILY NEW DONE",
            title: `今天的${label}新${kind === "image" ? "卡" : kind === "drill" ? "题" : "病例"}额度用完了`,
            body: `还有 ${queue.newAvailableCount} ${unit}新内容留到明天；已到期的复习仍会优先出现。`,
          }
        : {
            eyebrow: "QUEUE COMPLETE",
            title: `今天这栏${label}完成了`,
            body: "没有更多待学内容。可以看看今日统计，或者去卡库补几张/几题/几个病例；不会无限循环。",
          };

  const showComplete = hasContent && joined && queue.queue.length === 0 && !(queue.newRemaining === 0 && queue.newAvailableCount > 0);
  const showImageActions = kind === "image" && !hasContent;
  const showCaseActions = kind === "case" && !hasContent;
  const showDrillActions = kind === "drill" && (!hasContent || !joined);

  return (
    <div className="feed-end" data-testid={`feed-end-${kind}`}>
      <div className="feed-end-inner">
        <span className="eyebrow">{copy.eyebrow}</span>
        <div className={`feed-end-icon${showComplete ? " is-complete" : ""}`}>
          {showComplete ? <IconCheck size={30} /> : kind === "image" ? <IconImagePlus size={28} /> : kind === "drill" ? <IconDrill size={28} /> : <IconCase size={28} />}
        </div>
        <h2>{copy.title}</h2>
        <p className="feed-end-body">{copy.body}</p>

        {hasContent && joined && (
          <div className="feed-end-stats">
            <div>
              <span>今日已复习</span>
              <strong>{stat.reviewedToday}</strong>
            </div>
            <div>
              <span>当前到期</span>
              <strong>{stat.due}</strong>
            </div>
            <div>
              <span>今日新额度剩余</span>
              <strong>{queue.newRemaining}</strong>
            </div>
            <div>
              <span>复习记录</span>
              <strong>{stat.totalReviews}</strong>
            </div>
          </div>
        )}

        <div className="feed-end-actions">
          {showImageActions && (
            <>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onNewImage("library")}
              >
                <IconImagePlus size={16} />
                从相册选图
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onNewImage("camera")}
              >
                拍照建卡
              </button>
            </>
          )}
          {showCaseActions && (
            <button
              type="button"
              className="btn-primary"
              onClick={onImportCasePack}
            >
              <IconPlus size={16} />
              导入病例包
            </button>
          )}
          {showDrillActions && (
            <button type="button" className="btn-primary" onClick={onOpenLibrary}>
              <IconLibrary size={16} />
              打开卡库
            </button>
          )}
          {!showImageActions && !showCaseActions && !showDrillActions && (
            <button type="button" className="btn-primary" onClick={onOpenLibrary}>
              <IconLibrary size={16} />
              打开卡库
            </button>
          )}
          <button type="button" className="btn-text" onClick={onOpenLibrary}>
            {showImageActions || showCaseActions ? "查看卡库" : "补内容"}
          </button>
          <button type="button" className="btn-text" onClick={onOpenSettings}>
            设置 / 恢复示例
          </button>
        </div>

        <p className="feed-end-foot">
          {kind === "case"
            ? "病例为虚构教学病例，不用于临床决策。"
            : kind === "drill"
              ? "判读内容仅供医学教育；参考范围因实验室而异。"
              : "图片与标签只保存在本机；不要把可识别患者信息放进图片。"}
        </p>
      </div>
    </div>
  );
}

export function MedTokApp() {
  const {
    settings,
    loaded: settingsLoaded,
    updateSettings,
    reloadSettings,
  } = useSettings();
  const { toast, showToast, dismissToast } = useToast();

  const snapshot = useLiveQuery(
    async () => {
      const [
        reviewItems,
        images,
        imageCards,
        drillTemplates,
        cases,
        reviews,
        caseSessions,
      ] = await Promise.all([
        db.reviewItems.toArray(),
        db.images.toArray(),
        db.imageCards.toArray(),
        db.drillTemplates.toArray(),
        db.cases.toArray(),
        db.reviews.toArray(),
        db.caseSessions.toArray(),
      ]);
      return {
        reviewItems,
        images,
        imageCards,
        drillTemplates,
        cases,
        reviews,
        caseSessions,
      };
    },
    [],
    undefined,
  );

  const reviewItems = snapshot?.reviewItems ?? EMPTY_REVIEW_ITEMS;
  const images = snapshot?.images ?? EMPTY_IMAGES;
  const imageCards = snapshot?.imageCards ?? EMPTY_IMAGE_CARDS;
  const drillTemplates = snapshot?.drillTemplates ?? EMPTY_DRILL_TEMPLATES;
  const cases = snapshot?.cases ?? EMPTY_CASES;
  const reviews = snapshot?.reviews ?? EMPTY_REVIEWS;
  const caseSessions = snapshot?.caseSessions ?? EMPTY_CASE_SESSIONS;
  const ready = snapshot !== undefined;

  const [boot, setBoot] = useState<"booting" | "ready">("booting");
  const [now, setNow] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<ReviewKind>("image");
  const [sheet, setSheet] = useState<SheetView | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [casePlayer, setCasePlayer] = useState<CasePlayerState | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(
    null,
  );
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [ratingBusyId, setRatingBusyId] = useState<string | null>(null);
  const [caseStarting, setCaseStarting] = useState(false);
  const [skipped, setSkipped] =
    useState<Record<ReviewKind, Set<string>>>(emptyKindSet);
  const [priorityNew, setPriorityNew] =
    useState<Record<ReviewKind, Set<string>>>(emptyKindSet);
  const [activeIndex, setActiveIndex] =
    useState<Record<ReviewKind, number>>(emptyKindIndex);
  const [focusItem, setFocusItem] = useState<FocusItem | null>(null);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const packInputRef = useRef<HTMLInputElement>(null);
  const pendingImageSourceRef = useRef<"library" | "camera">("library");
  const ratingBusyRef = useRef(false);
  const caseStartingRef = useRef(false);
  const confirmRef = useRef<ConfirmRequest | null>(null);
  const deckRefs = useRef<Record<ReviewKind, FeedDeckHandle | null>>({
    image: null,
    drill: null,
    case: null,
  });
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const queuesRef = useRef<Record<ReviewKind, QueueResult> | null>(null);
  const prevQueueIdsRef = useRef<Record<ReviewKind, string[]>>({
    image: [],
    drill: [],
    case: [],
  });
  const queueInitializedRef = useRef(false);

  /* ---------------------------------------------------------------- */
  /* Boot + timers                                                     */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await ensureBoot();
        if (cancelled) return;
        await reloadSettings();
        const last = await readLastTab();
        if (cancelled) return;
        const initialTab: ReviewKind = isValidTab(last)
          ? last
          : result.settings.defaultTab;
        setActiveTab(initialTab);
        void saveLastTab(initialTab);
        if (result.starter?.failed.length) {
          showToast(
            `示例内容部分加载失败：${result.starter.failed[0]}`,
            "error",
            6000,
          );
        }
      } catch (caught) {
        if (!cancelled) {
          showToast(
            `本地数据初始化失败：${errorText(caught)}`,
            "error",
            6000,
          );
        }
      } finally {
        if (!cancelled) setBoot("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadSettings, showToast]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let removeListener: (() => Promise<void>) | undefined;

    void CapacitorApp.addListener("backButton", () => {
      if (hasOpenModalLayer()) {
        // Reuse the same Escape path as web overlays so dirty editors and
        // nested confirms follow their own close/confirm logic.
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          }),
        );
        return;
      }
      void CapacitorApp.exitApp();
    }).then((listener) => {
      if (cancelled) {
        void listener.remove();
        return;
      }
      removeListener = () => listener.remove();
    });

    return () => {
      cancelled = true;
      void removeListener?.();
    };
  }, []);

  const dataReady = ready && boot === "ready" && settingsLoaded;
  const showBoot = !dataReady;
  const showOnboarding = !showBoot && !settings.onboardingDone;
  const modalOpen = Boolean(
    sheet || editor || viewer || casePlayer || confirmRequest || showOnboarding,
  );

  /* ---------------------------------------------------------------- */
  /* Derived maps + queues                                             */
  /* ---------------------------------------------------------------- */

  const imageById = useMemo(
    () => new Map(images.map((image) => [image.id, image])),
    [images],
  );
  const cardById = useMemo(
    () => new Map(imageCards.map((card) => [card.id, card])),
    [imageCards],
  );
  const templateById = useMemo(
    () => new Map(drillTemplates.map((template) => [template.id, template])),
    [drillTemplates],
  );
  const caseById = useMemo(
    () => new Map(cases.map((caseDef) => [caseDef.id, caseDef])),
    [cases],
  );
  const itemById = useMemo(
    () => new Map(reviewItems.map((item) => [item.id, item])),
    [reviewItems],
  );
  const validImageCards = useMemo(
    () => imageCards.filter((card) => imageById.has(card.imageId)),
    [imageCards, imageById],
  );
  const enabledTemplateIds = useMemo(
    () =>
      new Set(
        drillTemplates
          .filter((template) => template.enabled)
          .map((template) => template.id),
      ),
    [drillTemplates],
  );
  const allowedRefIds = useMemo(
    () => ({
      image: new Set(validImageCards.map((card) => card.id)),
      drill: enabledTemplateIds,
      case: new Set(cases.map((caseDef) => caseDef.id)),
    }),
    [validImageCards, enabledTemplateIds, cases],
  );

  const latestInProgressByCase = useMemo(() => {
    const map = new Map<string, CaseSession>();
    for (const session of caseSessions) {
      if (session.status !== "in_progress") continue;
      const previous = map.get(session.caseId);
      if (!previous || session.updatedAt > previous.updatedAt) {
        map.set(session.caseId, session);
      }
    }
    return map;
  }, [caseSessions]);

  const queues = useMemo(() => {
    const result = {} as Record<ReviewKind, QueueResult>;
    for (const kind of REVIEW_KINDS) {
      result[kind] = buildQueue({
        kind,
        items: reviewItems,
        now,
        newIntroducedToday: countNewIntroducedToday(reviews, kind, now),
        dailyNewLimit: settings.dailyNew[kind],
        skippedIds: skipped[kind],
        allowedRefIds: allowedRefIds[kind],
        priorityItemIds: priorityNew[kind],
      });
    }
    return result;
  }, [reviewItems, now, reviews, settings.dailyNew, skipped, allowedRefIds, priorityNew]);
  queuesRef.current = queues;

  const stats = useMemo(
    () =>
      computeStats({
        reviewItems,
        reviews,
        imageCards,
        drillTemplates,
        cases,
        settings,
        now,
      }),
    [reviewItems, reviews, imageCards, drillTemplates, cases, settings, now],
  );

  /* ---------------------------------------------------------------- */
  /* Queue index stability + new-card focus                            */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!dataReady) return;
    const currentIds = {
      image: queues.image.queue.map((item) => item.id),
      drill: queues.drill.queue.map((item) => item.id),
      case: queues.case.queue.map((item) => item.id),
    } as Record<ReviewKind, string[]>;
    if (!queueInitializedRef.current) {
      queueInitializedRef.current = true;
      prevQueueIdsRef.current = currentIds;
      return;
    }
    for (const kind of REVIEW_KINDS) {
      const prevIds = prevQueueIdsRef.current[kind];
      const newIds = currentIds[kind];
      const prevActive = activeIndexRef.current[kind];
      const safePrevious = Math.min(prevActive, prevIds.length);
      const activeId =
        safePrevious < prevIds.length ? prevIds[safePrevious] : null;
      let nextIndex: number;
      if (activeId) {
        const found = newIds.indexOf(activeId);
        nextIndex = found >= 0 ? found : Math.min(safePrevious, newIds.length);
      } else {
        nextIndex = newIds.length;
      }
      if (nextIndex !== prevActive) {
        setActiveIndex((previous) => ({
          ...previous,
          [kind]: nextIndex,
        }));
        window.requestAnimationFrame(() => {
          deckRefs.current[kind]?.scrollToIndex(nextIndex, "auto");
        });
      }
      prevQueueIdsRef.current[kind] = newIds;
    }
  }, [queues, dataReady]);

  useEffect(() => {
    if (!focusItem || !dataReady) return;
    const index = queues[focusItem.kind].queue.findIndex(
      (item) => item.id === focusItem.id,
    );
    if (index < 0) return;
    setActiveIndex((previous) => ({
      ...previous,
      [focusItem.kind]: index,
    }));
    setActiveTab(focusItem.kind);
    void saveLastTab(focusItem.kind);
    setFocusItem(null);
    window.requestAnimationFrame(() => {
      deckRefs.current[focusItem.kind]?.scrollToIndex(index, "smooth");
    });
  }, [focusItem, queues, dataReady]);

  /* ---------------------------------------------------------------- */
  /* Handlers                                                          */
  /* ---------------------------------------------------------------- */

  const requestConfirm = useCallback((request: ConfirmRequest) => {
    confirmRef.current = request;
    setConfirmRequest(request);
  }, []);

  const closeConfirm = useCallback(() => {
    if (confirmBusy) return;
    confirmRef.current = null;
    setConfirmRequest(null);
  }, [confirmBusy]);

  const runConfirm = useCallback(async () => {
    const request = confirmRef.current;
    if (!request) return;
    setConfirmBusy(true);
    try {
      await request.onConfirm();
    } catch (caught) {
      showToast(errorText(caught), "error", 6000);
    } finally {
      setConfirmBusy(false);
      confirmRef.current = null;
      setConfirmRequest(null);
    }
  }, [showToast]);

  const changeTab = useCallback((tab: ReviewKind) => {
    setActiveTab(tab);
    void saveLastTab(tab);
  }, []);

  const handleActiveIndexChange = useCallback(
    (kind: ReviewKind, index: number) => {
      setActiveIndex((previous) =>
        previous[kind] === index ? previous : { ...previous, [kind]: index },
      );
    },
    [],
  );

  const handleRate = useCallback(
    async (
      item: ReviewItem,
      rating: RatingValue,
      detail: ReviewDetail,
      elapsedMs: number,
      correct: boolean | null,
    ) => {
      if (ratingBusyRef.current) return;
      if (!isRatingValue(rating)) return;
      ratingBusyRef.current = true;
      setRatingBusyId(item.id);
      try {
        await rateReviewItem({
          itemId: item.id,
          rating,
          correct,
          elapsedMs,
          detail,
          retention: settings.fsrsRetention,
          now: Date.now(),
        } satisfies RateReviewParams);
      } catch (caught) {
        showToast(errorText(caught), "error", 5000);
      } finally {
        ratingBusyRef.current = false;
        setRatingBusyId(null);
      }
    },
    [settings.fsrsRetention, showToast],
  );

  const handleSkip = useCallback(
    (itemId: string, kind: ReviewKind) => {
      setSkipped((previous) => {
        const next = new Set(previous[kind]);
        next.add(itemId);
        return { ...previous, [kind]: next };
      });
      showToast("已跳过本次；不影响 FSRS 进度。", "info", 1700);
    },
    [showToast],
  );

  const handleFlag = useCallback(
    async (item: ReviewItem) => {
      try {
        const updated = await toggleReviewItemFlagged(item.id);
        showToast(
          updated?.flagged
            ? "已标记内容有问题，并从队列移除。"
            : "已取消标记。",
          "info",
          2200,
        );
      } catch (caught) {
        showToast(errorText(caught), "error", 5000);
      }
    },
    [showToast],
  );

  const handlePause = useCallback(
    async (item: ReviewItem) => {
      try {
        if (item.kind === "drill") {
          const template = templateById.get(item.refId);
          if (!template) return;
          await setDrillTemplateEnabled(
            template.id,
            !template.enabled,
            Date.now(),
          );
          showToast(
            !template.enabled ? "已暂停判读模板。" : "已恢复判读模板。",
            "info",
            2200,
          );
          return;
        }
        const updated = await toggleReviewItemSuspended(item.id);
        showToast(
          updated?.suspended
            ? "已暂停，可到卡库恢复。"
            : "已恢复学习。",
          "info",
          2200,
        );
      } catch (caught) {
        showToast(errorText(caught), "error", 5000);
      }
    },
    [showToast, templateById],
  );

  const handleToggleSuspendById = useCallback(
    async (itemId: string) => {
      const item = itemById.get(itemId);
      if (item) await handlePause(item);
    },
    [itemById, handlePause],
  );

  const handleStartCase = useCallback(
    async (caseDef: CaseDef, forceNew: boolean) => {
      if (caseStartingRef.current) return;
      caseStartingRef.current = true;
      setCaseStarting(true);
      setSheet(null);
      try {
        const session = await beginCaseSession(caseDef, {
          forceNew,
          now: Date.now(),
        });
        setCasePlayer({ caseDef, session });
      } catch (caught) {
        showToast(errorText(caught), "error", 5000);
      } finally {
        caseStartingRef.current = false;
        setCaseStarting(false);
      }
    },
    [showToast],
  );

  const handleCaseCompleted = useCallback(
    (session: CaseSession) => {
      void session;
      setCasePlayer(null);
      showToast("病例已完成，已写入 FSRS 复习安排。", "success", 3200);
    },
    [showToast],
  );

  const handleCaseClose = useCallback(
    (message?: string) => {
      setCasePlayer(null);
      if (message) showToast(message, "info", 2400);
    },
    [showToast],
  );

  const handleToggleTemplate = useCallback(
    async (template: DrillTemplate) => {
      try {
        await setDrillTemplateEnabled(
          template.id,
          !template.enabled,
          Date.now(),
        );
        showToast(
          !template.enabled ? "已启用该模板。" : "已停用该模板。",
          "info",
          2200,
        );
      } catch (caught) {
        showToast(errorText(caught), "error", 5000);
      }
    },
    [showToast],
  );

  const handleAddTemplate = useCallback(
    async (template: DrillTemplate) => {
      try {
        await setDrillTemplateEnabled(template.id, true, Date.now());
        showToast("已加入学习队列。", "success", 2200);
      } catch (caught) {
        showToast(errorText(caught), "error", 5000);
      }
    },
    [showToast],
  );

  const handleEditImage = useCallback(
    (card: ImageCard) => {
      const image = imageById.get(card.imageId);
      if (!image) {
        showToast("找不到这张图片，可能已被删除。", "error", 4000);
        return;
      }
      setEditor({ image, card });
    },
    [imageById, showToast],
  );

  const handleDeleteImage = useCallback(
    (card: ImageCard) => {
      requestConfirm({
        title: "删除这张图片卡？",
        message: `“${card.title}”的遮罩、复习项和复习记录会一起删除；如果图片没有被其他卡引用，也会删除图片文件。`,
        confirmLabel: "删除图片卡",
        danger: true,
        testId: "confirm-delete-image",
        onConfirm: async () => {
          await deleteImageCard(card.id);
          showToast("已删除图片卡。", "success", 2200);
        },
      });
    },
    [requestConfirm, showToast],
  );

  const handleDeleteCase = useCallback(
    (caseDef: CaseDef) => {
      requestConfirm({
        title: "删除这个病例？",
        message: `“${caseDef.title}”及其复习项、复习记录、病例会话会一起删除。此操作不可撤销。`,
        confirmLabel: "删除病例",
        danger: true,
        testId: "confirm-delete-case",
        onConfirm: async () => {
          await deleteCase(caseDef.id);
          showToast("已删除病例。", "success", 2200);
        },
      });
    },
    [requestConfirm, showToast],
  );

  /* ---------------------------------------------------------------- */
  /* Images: privacy → file picker → compress → editor                */
  /* ---------------------------------------------------------------- */

  const requestNewImage = useCallback(
    (source: "library" | "camera") => {
      pendingImageSourceRef.current = source;
      requestConfirm({
        title: "导入图片前请确认",
        message: (
          <>
            <p>{PRIVACY_NOTICE}</p>
            <p>
              仅接受 PNG / JPEG / WebP，单文件 ≤10 MB；不支持 SVG。导入时会重新编码并去除
              EXIF/GPS 信息。
            </p>
          </>
        ),
        confirmLabel: "继续选择图片",
        testId: "confirm-privacy",
        onConfirm: () => {
          const input =
            pendingImageSourceRef.current === "camera"
              ? cameraInputRef.current
              : galleryInputRef.current;
          input?.click();
        },
      });
    },
    [requestConfirm],
  );

  const handleImageFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const validationError = validateImageFile({
        name: file.name,
        type: file.type,
        size: file.size,
      });
      if (validationError) {
        showToast(validationError, "error", 5000);
        return;
      }
      try {
        const compressed = await compressImage(file, {
          maxEdge: settings.imageMaxEdge,
          quality: settings.imageQuality,
        });
        const image: MedImage = {
          id: newId("image"),
          blob: compressed.blob,
          mime: compressed.mime,
          width: compressed.width,
          height: compressed.height,
          originalName: file.name,
          source: "user",
          createdAt: Date.now(),
        };
        setSheet(null);
        changeTab("image");
        setEditor({ image });
      } catch (caught) {
        showToast(
          caught instanceof ImageProcessingError
            ? caught.message
            : "图片处理失败，请换一张图片重试。",
          "error",
          5000,
        );
      }
    },
    [changeTab, settings.imageMaxEdge, settings.imageQuality, showToast],
  );

  const handleEditorSave = useCallback(
    async (payload: {
      title: string;
      prompt: string;
      masks: MaskRegion[];
      tags: string[];
      difficulty: 1 | 2 | 3;
      resetProgress: boolean;
    }) => {
      if (!editor) return;
      const now = Date.now();
      if (editor.card) {
        const updated: ImageCard = {
          ...editor.card,
          title: payload.title,
          prompt: payload.prompt,
          masks: payload.masks,
          tags: payload.tags,
          difficulty: payload.difficulty,
        };
        await updateImageCard(updated, {
          resetProgress: payload.resetProgress,
          now,
        });
        setEditor(null);
        showToast("图片卡已更新。", "success", 2200);
        return;
      }

      const card: ImageCard = {
        id: newId("card"),
        imageId: editor.image.id,
        title: payload.title,
        prompt: payload.prompt,
        masks: payload.masks,
        tags: payload.tags,
        difficulty: payload.difficulty,
        source: "user",
        createdAt: now,
      };
      await createImageCard(editor.image, card, now);
      const itemId = `image:${card.id}`;
      const remaining = queuesRef.current?.image.newRemaining ?? 0;
      setPriorityNew((previous) => {
        const next = new Set(previous.image);
        next.add(itemId);
        return { ...previous, image: next };
      });
      setEditor(null);
      setSheet(null);
      changeTab("image");
      if (remaining > 0) {
        setFocusItem({ kind: "image", id: itemId });
        showToast("图片卡已保存，已加入本次刷图流。", "success", 2600);
      } else {
        showToast(
          "图片卡已保存。今日新卡额度已用完，卡片已存入卡库。",
          "info",
          3400,
        );
      }
    },
    [changeTab, editor, showToast],
  );

  const handleEditorCancel = useCallback(
    (dirty: boolean) => {
      if (!dirty) {
        setEditor(null);
        return;
      }
      requestConfirm({
        title: "放弃未保存的修改？",
        message: "关闭后，本次编辑/新建的遮罩和标签不会保存。",
        confirmLabel: "放弃修改",
        cancelLabel: "继续编辑",
        danger: true,
        testId: "confirm-discard-editor",
        onConfirm: () => {
          setEditor(null);
        },
      });
    },
    [requestConfirm],
  );

  /* ---------------------------------------------------------------- */
  /* Case pack + backup + settings actions                             */
  /* ---------------------------------------------------------------- */

  const handlePickCasePack = useCallback(() => {
    packInputRef.current?.click();
  }, []);

  const handleCasePackFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const text = await file.text();
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        showToast("病例包不是有效的 JSON 文件。", "error", 5000);
        return;
      }
      try {
        const result = await importCasePack(raw, { now: Date.now() });
        const skippedText = result.casesSkipped
          ? `；${result.casesSkipped} 个已存在，已跳过`
          : "";
        const unreviewedText = result.unreviewedCases
          ? `；其中 ${result.unreviewedCases} 个未审核，请谨慎使用`
          : "";
        showToast(
          `病例包已导入：新增 ${result.casesAdded} 个病例${skippedText}${unreviewedText}。`,
          "success",
          5000,
        );
      } catch (caught) {
        showToast(
          caught instanceof CasePackError
            ? `${caught.message} ${caught.issues.slice(0, 2).join(" ")}`
            : errorText(caught),
          "error",
          7000,
        );
      }
    },
    [showToast],
  );

  const handleDownloadCasePackTemplate = useCallback(async () => {
    try {
      const template = emptyCasePackTemplate(Date.now());
      const blob = new Blob([JSON.stringify(template, null, 2)], {
        type: "application/json",
      });
      const result = await saveBlob(blob, "medtok-case-pack-template.json", {
        title: "MedTok 病例包模板",
        text: "病例包结构模板；请替换示例内容后再分发。",
      });
      if (result !== "cancelled") {
        showToast(
          "已导出病例包结构模板，请替换其中的示例文字后再分发。",
          "success",
          3600,
        );
      }
    } catch (caught) {
      showToast(errorText(caught), "error", 5000);
    }
  }, [showToast]);

  const handleExportBackup = useCallback(async () => {
    try {
      const exported = await exportBackup(db, Date.now());
      const result = await saveBlob(exported.blob, exported.filename, {
        title: "MedTok 数据备份",
        text: `MedTok 本地学习数据备份（${exported.imageCount} 张图片）。请妥善保管。`,
      });
      if (result !== "cancelled") {
        showToast(
          `已导出备份（${exported.imageCount} 张图片）。请妥善保管。`,
          "success",
          3200,
        );
      }
    } catch (caught) {
      showToast(errorText(caught), "error", 6000);
    }
  }, [showToast]);

  const resetSessionAfterReplace = useCallback(() => {
    queueInitializedRef.current = false;
    prevQueueIdsRef.current = { image: [], drill: [], case: [] };
    setActiveIndex(emptyKindIndex());
    setSkipped(emptyKindSet());
    setPriorityNew(emptyKindSet());
    setFocusItem(null);
  }, []);

  const handleImportBackup = useCallback(
    async (file: File, mode: BackupImportMode) => {
      let parsed;
      try {
        parsed = await parseBackupFile(file);
      } catch (caught) {
        showToast(errorText(caught), "error", 7000);
        return;
      }

      const runImport = async () => {
        const result = await importBackup(parsed, { mode, now: Date.now() });
        await reloadSettings();
        const storedSettings = await readSettings();
        const last = await readLastTab();
        if (mode === "replace") {
          resetSessionAfterReplace();
          changeTab(isValidTab(last) ? last : storedSettings.defaultTab);
        }
        showToast(backupSummary(result), "success", 5000);
      };

      if (mode === "replace") {
        requestConfirm({
          title: "替换全部本地数据？",
          message: (
            <>
              <p>
                备份中的内容会替换当前全部本地数据（图片、图片卡、病例、判读记录、设置）。
                当前数据将无法恢复。
              </p>
              <p>建议先导出当前备份。</p>
            </>
          ),
          confirmLabel: "替换并导入",
          danger: true,
          testId: "confirm-backup-replace",
          onConfirm: runImport,
        });
      } else {
        await runImport();
      }
    },
    [
      changeTab,
      reloadSettings,
      requestConfirm,
      resetSessionAfterReplace,
      showToast,
    ],
  );

  const handleRestoreStarter = useCallback(async () => {
    try {
      const result = await seedStarter({ database: db, now: Date.now() });
      if (result.failed.length > 0) {
        showToast(
          `恢复示例内容部分失败：${result.failed[0]}`,
          "error",
          6000,
        );
        return;
      }
      await db.kv.put({ key: SEED_MARKER_KV_KEY, value: SEED_VERSION });
      showToast(
        `示例内容已恢复：图片卡 +${result.cardsAdded}，病例 +${result.casesAdded}，判读项 +${result.drillItemsAdded}。`,
        "success",
        4000,
      );
    } catch (caught) {
      showToast(errorText(caught), "error", 6000);
    }
  }, [showToast]);

  const handleClearAll = useCallback(() => {
    requestConfirm({
      title: "清空全部本地数据？",
      message: (
        <>
          <p>
            会删除本地图片、图片卡、病例、复习记录、病例会话和设置；内置判读模板定义会保留。
            此操作不可撤销。
          </p>
          <p>建议先在设置里导出备份。示例内容可在这之后重新恢复。</p>
        </>
      ),
      confirmLabel: "清空数据",
      danger: true,
      testId: "confirm-clear",
      onConfirm: async () => {
        await clearAllData(db);
        await reloadSettings();
        queueInitializedRef.current = false;
        prevQueueIdsRef.current = { image: [], drill: [], case: [] };
        setActiveIndex(emptyKindIndex());
        setSkipped(emptyKindSet());
        setPriorityNew(emptyKindSet());
        setFocusItem(null);
        changeTab("image");
        showToast("已清空本地数据。可在设置里恢复示例内容。", "success", 4200);
      },
    });
  }, [changeTab, reloadSettings, requestConfirm, showToast]);

  const handleChangeDefaultTab = useCallback(
    (tab: ReviewKind) => {
      updateSettings({ defaultTab: tab });
      void saveLastTab(tab);
    },
    [updateSettings],
  );

  const handleOnboardingStart = useCallback(() => {
    updateSettings({ onboardingDone: true });
  }, [updateSettings]);

  /* ---------------------------------------------------------------- */
  /* Keyboard navigation                                               */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (modalOpen || !dataReady) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          "input, textarea, select, [contenteditable='true']",
        )
      ) {
        return;
      }
      const kind = activeTab;
      const queue = queues[kind].queue;
      const current = activeIndex[kind];
      let next: number | null = null;
      if (event.key === "ArrowDown" || event.key === "PageDown") {
        next = Math.min(queue.length, current + 1);
      } else if (event.key === "ArrowUp" || event.key === "PageUp") {
        next = Math.max(0, current - 1);
      } else if (event.key === "Home") {
        next = 0;
      } else if (event.key === "End") {
        next = queue.length;
      }
      if (next === null) return;
      event.preventDefault();
      if (next === current) return;
      setActiveIndex((previous) => ({ ...previous, [kind]: next as number }));
      deckRefs.current[kind]?.scrollToIndex(next, "smooth");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, activeTab, dataReady, modalOpen, queues]);

  /* ---------------------------------------------------------------- */
  /* Render helpers                                                    */
  /* ---------------------------------------------------------------- */

  const statByKind = useMemo(() => {
    const map = {} as Record<ReviewKind, (typeof stats.byKind)[number]>;
    for (const stat of stats.byKind) map[stat.kind] = stat;
    return map;
  }, [stats.byKind]);

  const renderMissing = (kind: ReviewKind, item: ReviewItem) => (
    <article
      className="feed-card missing-content"
      data-testid="feed-card"
      data-card-id={item.id}
    >
      <span className="eyebrow">MISSING CONTENT</span>
      <h2>内容暂时找不到</h2>
      <p>
        这个复习项指向的{KIND_LABELS[kind]}内容不存在，可能已被删除或备份不完整。可以跳过本次，
        然后到卡库清理相关条目。
      </p>
      <button
        type="button"
        className="btn-primary"
        onClick={() => handleSkip(item.id, kind)}
      >
        跳过本次
      </button>
    </article>
  );

  const renderItem = (
    kind: ReviewKind,
    item: ReviewItem,
    index: number,
    active: boolean,
  ) => {
    const keyboardEnabled = active && activeTab === kind && !modalOpen;
    if (kind === "image") {
      const card = cardById.get(item.refId);
      if (!card) return renderMissing(kind, item);
      const image = imageById.get(card.imageId);
      return (
        <MaskFeedCard
          item={item}
          card={card}
          image={image}
          active={active}
          keyboardEnabled={keyboardEnabled}
          busy={ratingBusyId === item.id}
          retention={settings.fsrsRetention}
          showIntervals={settings.showIntervals}
          onRate={(rating, detail, elapsedMs) =>
            void handleRate(item, rating, detail, elapsedMs, null)
          }
          onSkip={() => handleSkip(item.id, "image")}
          onEdit={() => handleEditImage(card)}
          onFlag={() => void handleFlag(item)}
          onPause={() => void handlePause(item)}
          onOpenImage={() => {
            if (image) setViewer({ image, title: card.title });
          }}
        />
      );
    }
    if (kind === "drill") {
      const template = templateById.get(item.refId);
      if (!template) return renderMissing(kind, item);
      return (
        <DrillFeedCard
          item={item}
          template={template}
          active={active}
          keyboardEnabled={keyboardEnabled}
          busy={ratingBusyId === item.id}
          retention={settings.fsrsRetention}
          showIntervals={settings.showIntervals}
          onRate={(rating, detail, elapsedMs, correct) =>
            void handleRate(item, rating, detail, elapsedMs, correct)
          }
          onSkip={() => handleSkip(item.id, "drill")}
          onFlag={() => void handleFlag(item)}
          onPause={() => void handlePause(item)}
        />
      );
    }
    const caseDef = caseById.get(item.refId);
    if (!caseDef) return renderMissing(kind, item);
    const rawInProgress = latestInProgressByCase.get(caseDef.id) ?? null;
    const inProgress =
      rawInProgress && rawInProgress.caseVersion === caseDef.version
        ? rawInProgress
        : null;
    return (
      <CaseCoverCard
        item={item}
        caseDef={caseDef}
        inProgress={inProgress}
        active={active}
        busy={caseStarting}
        onStart={() => void handleStartCase(caseDef, false)}
        onSkip={() => handleSkip(item.id, "case")}
        onFlag={() => void handleFlag(item)}
        onPause={() => void handlePause(item)}
      />
    );
  };

  const imageHasContent = validImageCards.length > 0;
  const drillHasContent = drillTemplates.length > 0;
  const drillJoined = reviewItems.some((item) => item.kind === "drill");
  const caseHasContent = cases.length > 0;

  const endContent = (kind: ReviewKind) => (
    <EndView
      kind={kind}
      hasContent={
        kind === "image"
          ? imageHasContent
          : kind === "drill"
            ? drillHasContent
            : caseHasContent
      }
      joined={
        kind === "drill"
          ? drillJoined
          : kind === "image"
            ? imageHasContent
            : caseHasContent
      }
      stat={statByKind[kind]}
      queue={queues[kind]}
      onNewImage={requestNewImage}
      onOpenLibrary={() => setSheet("library")}
      onOpenSettings={() => setSheet("settings")}
      onImportCasePack={handlePickCasePack}
    />
  );

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  return (
    <div className="stage">
      <div className="stage-ambient" aria-hidden="true">
        <span className="orb orb-one" />
        <span className="orb orb-two" />
        <span className="orb orb-three" />
        <div className="stage-grid-lines" />
        <span className="stage-giant-word">MEDTOK</span>
      </div>

      <aside className="stage-side stage-side-left">
        <div className="stage-brand">
          <LogoMark size={36} />
          <span>MedTok</span>
        </div>
        <p className="stage-kicker">A FEED FOR MEDICAL RECALL</p>
        <h2 className="stage-title">
          刷图、判读、病例，
          <br />
          <span>一屏一个。</span>
        </h2>
        <p className="stage-lead">
          像刷短视频一样复习医学：先回忆，再揭示；ABG
          判读由算法出题；病例做临床决策。没有后端，所有数据只在本机。
        </p>
        <ul className="stage-points">
          <li>
            <span>01</span>
            <div>
              <strong>刷图 · 图片遮挡</strong>
              <p>用自己的图片做遮挡卡，FSRS 负责安排复习</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <strong>判读 · ABG</strong>
              <p>8 个模板，四个选项，逐步解析与来源</p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <strong>病例 · 临床决策</strong>
              <p>分支病例，评分、目标与路径回顾</p>
            </div>
          </li>
        </ul>
        <div className="stage-keys">
          <kbd>↑</kbd>
          <kbd>↓</kbd>
          <span>切换卡片；空格揭示图片；1–4 选择判读选项</span>
        </div>
        <p className="stage-legal">
          仅供医学教育，不用于诊断、治疗或患者个体化决策。示例内容标注为示例/待审核。
        </p>
      </aside>

      <div className="phone-shell" data-testid="phone-shell">
        {showBoot ? (
          <BootScreen />
        ) : (
          <>
            <header className="app-topbar">
              <div className="brand">
                <LogoMark size={30} />
                <span className="brand-name">MedTok</span>
                <span className="brand-beta">LOCAL</span>
              </div>
              <div className="topbar-actions">
                <button
                  type="button"
                  className="topbar-action"
                  onClick={() => setSheet("library")}
                  aria-label="打开卡库"
                  data-testid="open-library"
                >
                  <IconLibrary size={17} />
                  <span>卡库</span>
                </button>
                <button
                  type="button"
                  className="topbar-action"
                  onClick={() => setSheet("stats")}
                  aria-label="打开统计"
                  data-testid="open-stats"
                >
                  <IconStats size={17} />
                  <span>统计</span>
                </button>
                <button
                  type="button"
                  className="topbar-action"
                  onClick={() => setSheet("settings")}
                  aria-label="打开设置"
                  data-testid="open-settings"
                >
                  <IconSettings size={17} />
                  <span>设置</span>
                </button>
              </div>
            </header>

            <nav className="feed-tabs" role="tablist" aria-label="学习模块">
              {REVIEW_KINDS.map((kind) => {
                const count = queues[kind].queue.length;
                return (
                  <button
                    key={kind}
                    id={`feed-tab-${kind}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === kind}
                    aria-controls={`feed-panel-${kind}`}
                    className={`feed-tab${activeTab === kind ? " is-active" : ""}`}
                    onClick={() => changeTab(kind)}
                    data-testid={`tab-${kind}`}
                  >
                    <span>{KIND_TAB_LABELS[kind]}</span>
                    <span
                      className="tab-count"
                      data-empty={count === 0 ? "true" : "false"}
                      data-testid={`tab-count-${kind}`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="feed-area">
              {REVIEW_KINDS.map((kind) => (
                <FeedDeck
                  key={kind}
                  ref={(handle) => {
                    deckRefs.current[kind] = handle;
                  }}
                  items={queues[kind].queue}
                  activeIndex={Math.min(
                    activeIndex[kind],
                    queues[kind].queue.length,
                  )}
                  visible={activeTab === kind}
                  onActiveIndexChange={(index) =>
                    handleActiveIndexChange(kind, index)
                  }
                  renderItem={(item, index, active) =>
                    renderItem(kind, item, index, active)
                  }
                  endContent={endContent(kind)}
                  label={`${KIND_LABELS[kind]}学习队列`}
                  testId={`feed-pane-${kind}`}
                  panelId={`feed-panel-${kind}`}
                />
              ))}
            </div>

            {sheet === "library" && (
              <LibrarySheet
                images={images}
                imageCards={imageCards}
                drillTemplates={drillTemplates}
                cases={cases}
                reviewItems={reviewItems}
                caseSessions={caseSessions}
                now={now}
                onClose={() => setSheet(null)}
                onNewImageCard={requestNewImage}
                onEditImage={handleEditImage}
                onDeleteImage={handleDeleteImage}
                onToggleSuspend={(itemId) => void handleToggleSuspendById(itemId)}
                onToggleFlag={(itemId) => {
                  const item = itemById.get(itemId);
                  if (item) void handleFlag(item);
                }}
                onToggleTemplate={(template) => void handleToggleTemplate(template)}
                onAddTemplate={(template) => void handleAddTemplate(template)}
                onStartCase={(caseDef, forceNew) =>
                  void handleStartCase(caseDef, forceNew)
                }
                onDeleteCase={handleDeleteCase}
                onImportCasePack={handlePickCasePack}
                onDownloadCasePackTemplate={handleDownloadCasePackTemplate}
              />
            )}
            {sheet === "stats" && (
              <StatsSheet
                reviewItems={reviewItems}
                reviews={reviews}
                imageCards={imageCards}
                drillTemplates={drillTemplates}
                cases={cases}
                settings={settings}
                now={now}
                onClose={() => setSheet(null)}
              />
            )}
            {sheet === "settings" && (
              <SettingsSheet
                settings={settings}
                updateSettings={updateSettings}
                onChangeDefaultTab={handleChangeDefaultTab}
                onClose={() => setSheet(null)}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
                onImportCasePack={async (file) => {
                  await handleCasePackFile(file);
                }}
                onDownloadCasePackTemplate={handleDownloadCasePackTemplate}
                onRestoreStarter={handleRestoreStarter}
                onClearAll={handleClearAll}
              />
            )}

            {editor && (
              <MaskEditor
                image={editor.image}
                card={editor.card}
                onSave={handleEditorSave}
                onCancel={handleEditorCancel}
              />
            )}
            {viewer && (
              <ImageViewer
                image={viewer.image}
                title={viewer.title}
                onClose={() => setViewer(null)}
              />
            )}
            {casePlayer && (
              <CasePlayer
                key={casePlayer.session.id}
                caseDef={casePlayer.caseDef}
                initialSession={casePlayer.session}
                onClose={handleCaseClose}
                onCompleted={handleCaseCompleted}
              />
            )}

            {showOnboarding && (
              <Onboarding onStart={handleOnboardingStart} />
            )}

            {confirmRequest && (
              <ConfirmDialog
                title={confirmRequest.title}
                message={confirmRequest.message}
                confirmLabel={confirmRequest.confirmLabel}
                cancelLabel={confirmRequest.cancelLabel}
                danger={confirmRequest.danger}
                busy={confirmBusy}
                testId={confirmRequest.testId}
                onConfirm={runConfirm}
                onCancel={closeConfirm}
              />
            )}

            <Toast toast={toast} onDismiss={dismissToast} />

            <input
              ref={galleryInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              data-testid="image-input-gallery"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void handleImageFile(file);
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              data-testid="image-input-camera"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void handleImageFile(file);
              }}
            />
            <input
              ref={packInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              data-testid="case-pack-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void handleCasePackFile(file);
              }}
            />
          </>
        )}
      </div>

      <aside className="stage-side stage-side-right" aria-label="今日计划概览">
        <div className="stage-panel">
          <div className="stage-panel-head">
            <span className="stage-kicker">TODAY</span>
            <span className="stage-panel-tab">今日计划</span>
          </div>
          <p className="stage-panel-rule">
            到期优先，新内容受每日上限限制；刷新或重启后回到上次使用的模块。
          </p>
          <div className="stage-panel-list">
            {REVIEW_KINDS.map((kind) => {
              const kindStat = statByKind[kind];
              const count = queues[kind].queue.length;
              return (
                <button
                  type="button"
                  className="stage-plan-row"
                  key={kind}
                  onClick={() => changeTab(kind)}
                  aria-label={`切到${KIND_LABELS[kind]}，今日待学 ${count}`}
                >
                  <span className={`plan-dot plan-${kind}`} aria-hidden="true" />
                  <span className="plan-label">{KIND_LABELS[kind]}</span>
                  <span className="plan-sub">
                    到期 {kindStat?.due ?? 0} · 新{" "}
                    {kindStat?.newAvailable ?? 0}
                  </span>
                  <strong>{count}</strong>
                </button>
              );
            })}
          </div>
          <div className="stage-panel-foot">
            <div className="plan-summary">
              <span>今日已复习</span>
              <strong>{stats.today.reviewed}</strong>
              <span>连续</span>
              <strong>{stats.today.streak} 天</strong>
            </div>
            <div className="local-badge">
              <span className="local-dot" aria-hidden="true" />
              LOCAL / NO SERVER
            </div>
            <p>
              没有账号、遥测或外部 API。图片、卡片与复习记录只保存在本机 IndexedDB。
            </p>
          </div>
        </div>
        <div className="stage-source-note">
          <IconCheck size={15} />
          <p>
            医学教育辅助工具，不是医疗器械。判读与病例的示例内容需要临床审核后使用。
          </p>
        </div>
      </aside>
    </div>
  );
}
