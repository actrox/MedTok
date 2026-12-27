"use client";

import { useEffect, useMemo, useState } from "react";
import { longestPathSteps } from "@/lib/cases/engine";
import { formatDue } from "@/lib/fsrs";
import {
  CASE_SOURCE_LABELS,
  DIFFICULTY_LABELS,
  type CaseDef,
  type CaseSession,
  type DrillTemplate,
  type ImageCard,
  type MedImage,
  type ReviewItem,
} from "@/lib/schema";
import {
  IconCamera,
  IconCase,
  IconChevronLeft,
  IconDrill,
  IconEdit,
  IconFlag,
  IconImage,
  IconImagePlus,
  IconPause,
  IconPlay,
  IconPlus,
  IconSearch,
  IconTrash,
} from "./icons";
import { Sheet } from "./Sheet";

type SubtTab = "image" | "drill" | "case";
type StatusFilter =
  | "all"
  | "due"
  | "new"
  | "learning"
  | "review"
  | "suspended"
  | "flagged";

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: "全部状态",
  due: "已到期",
  new: "新内容",
  learning: "学习中",
  review: "复习中",
  suspended: "已暂停",
  flagged: "已标记",
};

export interface LibrarySheetProps {
  images: MedImage[];
  imageCards: ImageCard[];
  drillTemplates: DrillTemplate[];
  cases: CaseDef[];
  reviewItems: ReviewItem[];
  caseSessions: CaseSession[];
  now: number;
  onClose: () => void;
  onNewImageCard: (source: "library" | "camera") => void;
  onEditImage: (card: ImageCard) => void;
  onDeleteImage: (card: ImageCard) => void;
  onToggleSuspend: (itemId: string) => void;
  onToggleFlag: (itemId: string) => void;
  onToggleTemplate: (template: DrillTemplate) => void;
  onAddTemplate: (template: DrillTemplate) => void;
  onStartCase: (caseDef: CaseDef, forceNew: boolean) => void;
  onDeleteCase: (caseDef: CaseDef) => void;
  onImportCasePack: () => void;
  onDownloadCasePackTemplate: () => void;
}

function statusMatches(
  item: ReviewItem | undefined,
  status: StatusFilter,
  now: number,
): boolean {
  if (status === "all") return true;
  if (!item) return false;
  if (status === "due") {
    return !item.suspended && item.srs.state !== 0 && item.due <= now;
  }
  if (status === "new") return item.srs.state === 0 && !item.suspended;
  if (status === "learning") {
    return item.srs.state === 1 || item.srs.state === 3;
  }
  if (status === "review") return item.srs.state === 2;
  if (status === "suspended") return Boolean(item.suspended);
  if (status === "flagged") return Boolean(item.flagged);
  return true;
}

function statusChip(item: ReviewItem | undefined, now: number) {
  if (!item) {
    return <span className="status-chip">未加入</span>;
  }
  if (item.suspended) return <span className="status-chip is-muted">已暂停</span>;
  if (item.flagged) return <span className="status-chip is-warn">已标记</span>;
  if (item.srs.state === 0) return <span className="status-chip is-new">新</span>;
  if (item.due <= now) return <span className="status-chip is-due">到期</span>;
  return (
    <span className="status-chip">
      下次 {formatDue(item.due, now)}
    </span>
  );
}

export function LibrarySheet({
  images,
  imageCards,
  drillTemplates,
  cases,
  reviewItems,
  caseSessions,
  now,
  onClose,
  onNewImageCard,
  onEditImage,
  onDeleteImage,
  onToggleSuspend,
  onToggleFlag,
  onToggleTemplate,
  onAddTemplate,
  onStartCase,
  onDeleteCase,
  onImportCasePack,
  onDownloadCasePackTemplate,
}: LibrarySheetProps) {
  const [subtab, setSubtab] = useState<SubtTab>("image");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");

  const itemById = useMemo(
    () => new Map(reviewItems.map((item) => [item.id, item])),
    [reviewItems],
  );
  const imageById = useMemo(
    () => new Map(images.map((image) => [image.id, image])),
    [images],
  );

  const imageSignature = useMemo(
    () =>
      images
        .map((image) => `${image.id}:${image.createdAt}`)
        .sort()
        .join("|"),
    [images],
  );
  const imageUrls = useMemo(() => {
    const map = new Map<string, string>();
    for (const image of images) {
      map.set(image.id, URL.createObjectURL(image.blob));
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageSignature]);

  useEffect(
    () => () => {
      imageUrls.forEach((url) => URL.revokeObjectURL(url));
    },
    [imageUrls],
  );

  const sessionsByCase = useMemo(() => {
    const map = new Map<
      string,
      { inProgress: CaseSession | null; count: number }
    >();
    for (const session of caseSessions) {
      const entry = map.get(session.caseId) ?? { inProgress: null, count: 0 };
      entry.count += 1;
      if (
        session.status === "in_progress" &&
        (!entry.inProgress || session.updatedAt > entry.inProgress.updatedAt)
      ) {
        entry.inProgress = session;
      }
      map.set(session.caseId, entry);
    }
    return map;
  }, [caseSessions]);

  const needle = query.trim().toLowerCase();
  const matches = (values: string[]) =>
    !needle || values.join("\n").toLowerCase().includes(needle);

  const filteredCards = useMemo(() => {
    return imageCards
      .filter((card) => {
        const item = itemById.get(`image:${card.id}`);
        if (!statusMatches(item, status, now)) return false;
        return matches([card.title, ...card.tags, ...card.masks.map((m) => m.label)]);
      })
      .sort((a, b) => b.createdAt - a.createdAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageCards, itemById, status, now, needle]);

  const filteredTemplates = useMemo(() => {
    return drillTemplates.filter((template) => {
      const item = itemById.get(`drill:${template.id}`);
      if (!statusMatches(item, status, now)) return false;
      return matches([
        template.title,
        ...template.tags,
        template.reviewedBy ?? "",
      ]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drillTemplates, itemById, status, now, needle]);

  const filteredCases = useMemo(() => {
    return cases
      .filter((caseDef) => {
        const item = itemById.get(`case:${caseDef.id}`);
        if (!statusMatches(item, status, now)) return false;
        return matches([
          caseDef.title,
          caseDef.specialty,
          caseDef.author,
          ...caseDef.tags,
        ]);
      })
      .sort((a, b) => b.createdAt - a.createdAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cases, itemById, status, now, needle]);

  const total = imageCards.length + drillTemplates.length + cases.length;
  const emptyLibrary =
    imageCards.length === 0 && drillTemplates.length === 0 && cases.length === 0;

  const renderImageRow = (card: ImageCard) => {
    const item = itemById.get(`image:${card.id}`);
    const image = imageById.get(card.imageId);
    const url = imageUrls.get(card.imageId);
    return (
      <li key={card.id} className="library-row" data-testid="library-image-row">
        <div className="library-thumb">
          {url ? <img src={url} alt="" /> : <IconImage size={22} />}
        </div>
        <div className="library-row-main">
          <div className="library-row-title">
            <strong>{card.title}</strong>
            {statusChip(item, now)}
          </div>
          <div className="library-row-meta">
            {card.tags.slice(0, 4).map((tag) => (
              <span className="tag-chip" key={tag}>
                {tag}
              </span>
            ))}
            <span>{card.masks.length} 个遮罩</span>
            <span>难度：{DIFFICULTY_LABELS[card.difficulty]}</span>
          </div>
        </div>
        <div className="library-actions">
          <button
            type="button"
            className="icon-button"
            onClick={() => onEditImage(card)}
            aria-label={`编辑 ${card.title}`}
            title="编辑"
            data-testid="library-edit-image"
          >
            <IconEdit size={16} />
          </button>
          <button
            type="button"
            className={`icon-button${item?.suspended ? " is-active" : ""}`}
            onClick={() => item && onToggleSuspend(item.id)}
            aria-label={item?.suspended ? "恢复这张卡" : "暂停这张卡"}
            title={item?.suspended ? "恢复" : "暂停"}
            disabled={!item}
          >
            {item?.suspended ? <IconPlay size={16} /> : <IconPause size={16} />}
          </button>
          <button
            type="button"
            className={`icon-button${item?.flagged ? " is-active" : ""}`}
            onClick={() => item && onToggleFlag(item.id)}
            aria-label={item?.flagged ? "取消标记" : "标记内容有问题"}
            title="标记问题"
            disabled={!item}
          >
            <IconFlag size={16} />
          </button>
          <button
            type="button"
            className="icon-button icon-button-danger"
            onClick={() => onDeleteImage(card)}
            aria-label={`删除 ${card.title}`}
            title="删除"
            data-testid="library-delete-image"
          >
            <IconTrash size={16} />
          </button>
        </div>
      </li>
    );
  };

  return (
    <Sheet
      title="卡库"
      eyebrow="LIBRARY"
      onClose={onClose}
      testId="library-sheet"
    >
      <div className="library-top">
        <div className="library-subtabs" role="tablist" aria-label="卡库分类">
          {(
            [
              ["image", "图片卡", imageCards.length, IconImagePlus],
              ["drill", "判读模板", drillTemplates.length, IconDrill],
              ["case", "病例", cases.length, IconCase],
            ] as const
          ).map(([id, label, count, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subtab === id}
              className={`library-subtab${subtab === id ? " is-active" : ""}`}
              onClick={() => setSubtab(id)}
              data-testid={`library-tab-${id}`}
            >
              <Icon size={15} />
              {label}
              <span>{count}</span>
            </button>
          ))}
        </div>

        <div className="library-filters">
          <label className="search-field">
            <IconSearch size={16} />
            <span className="sr-only">搜索卡库</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                subtab === "image"
                  ? "搜索标题、标签..."
                  : subtab === "drill"
                    ? "搜索判读模板..."
                    : "搜索病例、专科..."
              }
              data-testid="library-search"
            />
          </label>
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as StatusFilter)
            }
            aria-label="按状态筛选"
            data-testid="library-status"
          >
            {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((key) => (
              <option key={key} value={key}>
                {STATUS_LABELS[key]}
              </option>
            ))}
          </select>
        </div>

        {subtab === "image" && (
          <div className="library-create-row">
            <button
              type="button"
              className="btn-primary btn-small"
              onClick={() => onNewImageCard("library")}
              data-testid="new-image-library"
            >
              <IconImagePlus size={16} />
              从相册选图
            </button>
            <button
              type="button"
              className="btn-secondary btn-small"
              onClick={() => onNewImageCard("camera")}
              data-testid="new-image-camera"
            >
              <IconCamera size={16} />
              拍照建卡
            </button>
            <span className="library-hint">
              图片只在本机；不要放入可识别患者信息
            </span>
          </div>
        )}

        {subtab === "drill" && (
          <p className="library-note">
            判读模板由代码版本提供，不能在这里编辑医学内容；可启用、停用或加入学习。
          </p>
        )}

        {subtab === "case" && (
          <div className="library-create-row">
            <button
              type="button"
              className="btn-primary btn-small"
              onClick={onImportCasePack}
              data-testid="import-case-pack"
            >
              <IconPlus size={16} />
              导入病例包
            </button>
            <button
              type="button"
              className="btn-text btn-small"
              onClick={onDownloadCasePackTemplate}
              data-testid="download-case-pack-template"
            >
              下载病例包模板
            </button>
            <span className="library-hint">
              病例包是 JSON 文件；不包含患者数据
            </span>
          </div>
        )}
      </div>

      <div className="library-list-wrap">
        {subtab === "image" && (
          <>
            {filteredCards.length === 0 ? (
              <div className="library-empty" data-testid="library-empty-image">
                <IconImagePlus size={28} />
                <h3>{imageCards.length === 0 ? "还没有图片卡" : "没有匹配的图片卡"}</h3>
                <p>
                  {imageCards.length === 0
                    ? "从相册或相机导入一张图片，画上遮罩和答案标签，就能开始复习。"
                    : "换一个关键词或状态筛选再试试。"}
                </p>
                {imageCards.length === 0 && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onNewImageCard("library")}
                  >
                    <IconImagePlus size={16} />
                    新建第一张图片卡
                  </button>
                )}
              </div>
            ) : (
              <ul className="library-list">{filteredCards.map(renderImageRow)}</ul>
            )}
          </>
        )}

        {subtab === "drill" && (
          <>
            {filteredTemplates.length === 0 ? (
              <div className="library-empty">
                <IconDrill size={28} />
                <h3>没有匹配的判读模板</h3>
                <p>
                  {drillTemplates.length === 0
                    ? "可以在设置里恢复示例内容，或重新启动应用以注册内置模板。"
                    : "换一个关键词或状态筛选再试试。"}
                </p>
              </div>
            ) : (
              <ul className="library-list">
                {filteredTemplates.map((template) => {
                  const item = itemById.get(`drill:${template.id}`);
                  return (
                    <li
                      key={template.id}
                      className="library-row library-row-template"
                      data-testid="library-template-row"
                    >
                      <div className="template-mark" aria-hidden="true">
                        <IconDrill size={22} />
                      </div>
                      <div className="library-row-main">
                        <div className="library-row-title">
                          <strong>{template.title}</strong>
                          {statusChip(item, now)}
                        </div>
                        <div className="library-row-meta">
                          <span>ABG</span>
                          <span>难度：{DIFFICULTY_LABELS[template.level]}</span>
                          <span
                            className={`review-badge${
                              template.reviewedBy ? " is-reviewed" : ""
                            }`}
                          >
                            {template.reviewedBy ? "已审核" : "示例 · 待审核"}
                          </span>
                          <span>{template.tags.slice(0, 2).join(" · ")}</span>
                        </div>
                      </div>
                      <div className="library-actions">
                        {item ? (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={template.enabled}
                            aria-label={`${template.enabled ? "停用" : "启用"} ${template.title}`}
                            className={`switch${template.enabled ? " is-on" : ""}`}
                            onClick={() => onToggleTemplate(template)}
                            data-testid="template-toggle"
                          >
                            <span />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-small btn-secondary"
                            onClick={() => onAddTemplate(template)}
                            data-testid="template-add"
                          >
                            加入学习
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {subtab === "case" && (
          <>
            {filteredCases.length === 0 ? (
              <div className="library-empty" data-testid="library-empty-case">
                <IconCase size={28} />
                <h3>{cases.length === 0 ? "还没有病例" : "没有匹配的病例"}</h3>
                <p>
                  {cases.length === 0
                    ? "导入一个病例包，或者在设置里恢复示例内容；也可以先体验示例病例。"
                    : "换一个关键词或状态筛选再试试。"}
                </p>
                {cases.length === 0 && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={onImportCasePack}
                  >
                    <IconPlus size={16} />
                    导入病例包
                  </button>
                )}
              </div>
            ) : (
              <ul className="library-list">
                {filteredCases.map((caseDef) => {
                  const item = itemById.get(`case:${caseDef.id}`);
                  const sessionInfo = sessionsByCase.get(caseDef.id);
                  const inProgress = sessionInfo?.inProgress ?? null;
                  const totalSteps = longestPathSteps(caseDef);
                  return (
                    <li
                      key={caseDef.id}
                      className="library-row library-row-case"
                      data-testid="library-case-row"
                    >
                      <div className="template-mark case-mark" aria-hidden="true">
                        <IconCase size={22} />
                      </div>
                      <div className="library-row-main">
                        <div className="library-row-title">
                          <strong>{caseDef.title}</strong>
                          {statusChip(item, now)}
                        </div>
                        <div className="library-row-meta">
                          <span>{caseDef.specialty}</span>
                          <span>
                            {CASE_SOURCE_LABELS[caseDef.source]} · v
                            {caseDef.version}
                          </span>
                          <span
                            className={`review-badge${
                              caseDef.reviewedBy ? " is-reviewed" : ""
                            }`}
                          >
                            {caseDef.reviewedBy
                              ? "已审核"
                              : caseDef.source === "starter"
                                ? "示例 · 待审核"
                                : "未审核"}
                          </span>
                          {inProgress && (
                            <span>
                              进行中 {inProgress.path.length}/{totalSteps} 步
                            </span>
                          )}
                          {!inProgress && sessionInfo && sessionInfo.count > 0 && (
                            <span>已玩过 {sessionInfo.count} 次</span>
                          )}
                        </div>
                      </div>
                      <div className="library-actions library-actions-case">
                        <button
                          type="button"
                          className="btn-small btn-primary"
                          onClick={() => onStartCase(caseDef, !inProgress)}
                          data-testid="library-start-case"
                        >
                          <IconPlay size={14} />
                          {inProgress ? "继续" : "开始"}
                        </button>
                        {(sessionInfo?.count ?? 0) > 0 && (
                          <button
                            type="button"
                            className="btn-small btn-secondary"
                            onClick={() => onStartCase(caseDef, true)}
                            title="重玩会开始一个新会话"
                            data-testid="library-replay-case"
                          >
                            重玩
                          </button>
                        )}
                        <button
                          type="button"
                          className={`icon-button${item?.suspended ? " is-active" : ""}`}
                          onClick={() => item && onToggleSuspend(item.id)}
                          aria-label={item?.suspended ? "恢复这个病例" : "暂停这个病例"}
                          title={item?.suspended ? "恢复" : "暂停"}
                          disabled={!item}
                        >
                          {item?.suspended ? (
                            <IconPlay size={16} />
                          ) : (
                            <IconPause size={16} />
                          )}
                        </button>
                        <button
                          type="button"
                          className={`icon-button${item?.flagged ? " is-active" : ""}`}
                          onClick={() => item && onToggleFlag(item.id)}
                          aria-label={item?.flagged ? "取消标记" : "标记病例有问题"}
                          title="标记问题"
                          disabled={!item}
                        >
                          <IconFlag size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-button icon-button-danger"
                          onClick={() => onDeleteCase(caseDef)}
                          aria-label={`删除 ${caseDef.title}`}
                          title="删除"
                          data-testid="library-delete-case"
                        >
                          <IconTrash size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {emptyLibrary && subtab !== "image" && (
          <p className="library-empty-note">
            卡库还是空的。可以到设置里“恢复示例内容”，或新建图片卡/导入病例包。
          </p>
        )}
        <button type="button" className="library-close-bottom" onClick={onClose}>
          <IconChevronLeft size={14} />
          返回学习
        </button>
      </div>
    </Sheet>
  );
}
