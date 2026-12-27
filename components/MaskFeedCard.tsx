"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDue, previewIntervals } from "@/lib/fsrs";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { useFitSize } from "@/lib/useFitSize";
import {
  DIFFICULTY_LABELS,
  RATING_LABELS,
  SOURCE_LABELS,
  type ImageCard,
  type MedImage,
  type RatingValue,
  type ReviewDetail,
  type ReviewItem,
} from "@/lib/schema";
import {
  IconEdit,
  IconEye,
  IconFlag,
  IconPause,
  IconSkip,
  IconX,
} from "./icons";

export interface MaskFeedCardProps {
  item: ReviewItem;
  card: ImageCard;
  image: MedImage | undefined;
  active: boolean;
  keyboardEnabled: boolean;
  busy: boolean;
  retention: number;
  showIntervals: boolean;
  onRate: (
    rating: RatingValue,
    detail: ReviewDetail,
    elapsedMs: number,
  ) => void;
  onSkip: () => void;
  onEdit: () => void;
  onFlag: () => void;
  onPause: () => void;
  onOpenImage: () => void;
}

export function MaskFeedCard({
  item,
  card,
  image,
  active,
  keyboardEnabled,
  busy,
  retention,
  showIntervals,
  onRate,
  onSkip,
  onEdit,
  onFlag,
  onPause,
  onOpenImage,
}: MaskFeedCardProps) {
  const url = useObjectUrl(image?.blob ?? null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fitSize = useFitSize(
    stageRef,
    image?.width ?? 0,
    image?.height ?? 0,
  );
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (active) startedAtRef.current = Date.now();
  }, [active, item.id]);

  useEffect(() => {
    setRevealed(new Set());
  }, [card.id, card.editedAt]);

  const previews = useMemo(
    () => previewIntervals(item, Date.now(), retention),
    [item, retention],
  );
  const answered = revealed.size > 0;
  const allRevealed = revealed.size >= card.masks.length;

  const reveal = (maskId: string) => {
    setRevealed((previous) => {
      if (previous.has(maskId)) return previous;
      const next = new Set(previous);
      next.add(maskId);
      return next;
    });
  };

  const revealAll = () => {
    setRevealed(new Set(card.masks.map((mask) => mask.id)));
  };

  useEffect(() => {
    if (!keyboardEnabled) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          "button, a, input, textarea, select, [contenteditable='true']",
        )
      ) {
        return;
      }
      if (event.key === " " || event.code === "Space") {
        if (!allRevealed) {
          event.preventDefault();
          revealAll();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboardEnabled, allRevealed, card.masks]);

  const rate = (rating: RatingValue) => {
    if (busy) return;
    const detail: ReviewDetail = {
      kind: "image",
      revealedMaskIds: card.masks
        .filter((mask) => revealed.has(mask.id))
        .map((mask) => mask.id),
      totalMasks: card.masks.length,
    };
    onRate(rating, detail, Math.max(0, Date.now() - startedAtRef.current));
  };

  const ratingClass = (rating: RatingValue) => {
    if (rating === 1) return "rating-again";
    if (rating === 2) return "rating-hard";
    if (rating === 3) return "rating-good";
    return "rating-easy";
  };

  return (
    <article
      className="feed-card mask-card"
      data-testid={active ? "feed-card" : undefined}
      data-card-id={card.id}
      aria-hidden={!active}
    >
      <div className="feed-card-head">
        <div className="feed-meta">
          <span className="source-pill">{SOURCE_LABELS[card.source]}</span>
          {card.tags.slice(0, 3).map((tag) => (
            <span className="tag-chip" key={tag}>
              {tag}
            </span>
          ))}
          <span
            className="difficulty"
            title={`难度：${DIFFICULTY_LABELS[card.difficulty]}`}
            aria-label={`难度 ${DIFFICULTY_LABELS[card.difficulty]}`}
          >
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={level <= card.difficulty ? "is-on" : ""}
                aria-hidden="true"
              />
            ))}
          </span>
        </div>
        <div className="feed-head-actions">
          <button
            type="button"
            className="icon-button"
            onClick={onEdit}
            aria-label="编辑图片卡"
            title="编辑"
            data-testid={active ? "edit-image-card" : undefined}
          >
            <IconEdit size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onFlag}
            aria-label="标记内容有问题"
            title="标记问题"
            data-testid={active ? "flag-card" : undefined}
          >
            <IconFlag size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onPause}
            aria-label="暂停这张卡"
            title="暂停"
            data-testid={active ? "pause-card" : undefined}
          >
            <IconPause size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onSkip}
            aria-label="跳过这张卡"
            title="跳过（仅本次）"
            data-testid={active ? "skip-card" : undefined}
          >
            <IconSkip size={17} />
          </button>
        </div>
      </div>

      <div className="mask-card-title">
        <h2>{card.title}</h2>
        <p>{card.prompt || "说出被遮住的结构"}</p>
      </div>

      <div className="image-stage" ref={stageRef}>
        {url ? (
          <div
            className="mask-image-wrap"
            style={
              fitSize
                ? { width: fitSize.width, height: fitSize.height }
                : { visibility: "hidden" }
            }
          >
            <img src={url} alt={card.title} draggable={false} />
            <div className="mask-layer">
              {card.masks.map((mask, index) => {
                const isRevealed = revealed.has(mask.id);
                return (
                  <button
                    key={mask.id}
                    type="button"
                    className={`mask-block mask-${mask.shape}${
                      isRevealed ? " is-revealed" : ""
                    }`}
                    style={{
                      left: `${mask.x * 100}%`,
                      top: `${mask.y * 100}%`,
                      width: `${mask.w * 100}%`,
                      height: `${mask.h * 100}%`,
                    }}
                    onClick={() => reveal(mask.id)}
                    aria-label={
                      isRevealed
                        ? `已揭示：${mask.label}`
                        : `遮罩 ${index + 1}，点击揭示答案`
                    }
                    aria-pressed={isRevealed}
                    disabled={isRevealed}
                  >
                    {!isRevealed && <span>{index + 1}</span>}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="viewer-trigger"
              onClick={onOpenImage}
              aria-label="放大查看图片"
              title="放大查看"
              data-testid={active ? "open-viewer" : undefined}
            >
              <IconEye size={16} />
            </button>
          </div>
        ) : (
          <div className="missing-image">
            <IconX size={26} />
            <p>找不到这张图片，可能已被删除。</p>
          </div>
        )}
      </div>

      <div className="mask-card-info">
        {answered ? (
          <ul className="revealed-list" aria-label="已揭示的答案">
            {card.masks.map((mask, index) =>
              revealed.has(mask.id) ? (
                <li key={mask.id}>
                  <span>{index + 1}</span>
                  <strong>{mask.label}</strong>
                  {mask.note && <em>{mask.note}</em>}
                </li>
              ) : null,
            )}
          </ul>
        ) : (
          <p className="recall-hint">
            先回忆，再点击遮罩；也可以一次显示全部答案。
          </p>
        )}
        <div className="mask-card-note">
          {card.source === "starter"
            ? `示例图 · ${image?.license ?? "CC BY 4.0"} · ${
                image?.attribution ?? "MedTok 原创示意图"
              }`
            : "自建卡 · 标签由你填写，准确性由你负责"}
          <span className="due-text">复习状态：{formatDue(item.due)}</span>
        </div>
      </div>

      {!answered && (
        <div className="mask-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={revealAll}
            data-testid={active ? "reveal-all" : undefined}
          >
            显示全部答案
          </button>
          <button
            type="button"
            className="btn-text"
            onClick={onSkip}
            data-testid={active ? "skip-card-bottom" : undefined}
          >
            跳过本次
          </button>
        </div>
      )}

      {answered && (
        <div className="rating-panel" data-testid={active ? "rating-panel" : undefined}>
          <div className="rating-head">
            <span className="eyebrow">SELF RATING</span>
            <p>这次回忆有多轻松？（不会自动判分）</p>
          </div>
          <div className="rating-buttons">
            {([1, 2, 3, 4] as RatingValue[]).map((rating) => (
              <button
                key={rating}
                type="button"
                className={`rating-button ${ratingClass(rating)}`}
                onClick={() => rate(rating)}
                disabled={busy}
                data-testid={active ? `rate-${rating}` : undefined}
              >
                <span>{RATING_LABELS[rating]}</span>
                {showIntervals && (
                  <small>{previews[rating].label}</small>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
