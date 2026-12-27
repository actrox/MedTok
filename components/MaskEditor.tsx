"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  clamp,
  clampMaskRegion,
  createMaskRegion,
  MAX_MASK_COUNT,
  MIN_MASK_EDGE,
  moveMask,
  normalizeBox,
  roundMaskValue,
  validateMasks,
} from "@/lib/image";
import { newId } from "@/lib/ids";
import { useModalLayer } from "@/lib/useModalLayer";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { useFitSize } from "@/lib/useFitSize";
import {
  DIFFICULTY_LABELS,
  type ImageCard,
  type MaskRegion,
  type MedImage,
  type MaskShape,
} from "@/lib/schema";
import {
  IconCheck,
  IconImage,
  IconTrash,
  IconUndo,
  IconX,
} from "./icons";

export interface MaskEditorPayload {
  title: string;
  prompt: string;
  masks: MaskRegion[];
  tags: string[];
  difficulty: 1 | 2 | 3;
  resetProgress: boolean;
}

export interface MaskEditorProps {
  image: MedImage;
  card?: ImageCard;
  onSave: (payload: MaskEditorPayload) => Promise<void> | void;
  onCancel: (dirty: boolean) => void;
}

type Interaction =
  | {
      kind: "draw";
      pointerId: number;
      start: { x: number; y: number };
      snapshot: MaskRegion[];
    }
  | {
      kind: "move" | "resize";
      pointerId: number;
      start: { x: number; y: number };
      startMask: MaskRegion;
      snapshot: MaskRegion[];
    };

function copyMasks(masks: MaskRegion[]): MaskRegion[] {
  return masks.map((mask) => ({ ...mask }));
}

export function MaskEditor({
  image,
  card,
  onSave,
  onCancel,
}: MaskEditorProps) {
  const [title, setTitle] = useState(card?.title ?? "");
  const [prompt, setPrompt] = useState(card?.prompt ?? "说出被遮住的结构");
  const [masks, setMasks] = useState<MaskRegion[]>(
    () => (card?.masks ? copyMasks(card.masks) : []),
  );
  const [tagsText, setTagsText] = useState(card?.tags.join("，") ?? "");
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(card?.difficulty ?? 1);
  const [resetProgress, setResetProgress] = useState(false);
  const [drawShape, setDrawShape] = useState<MaskShape>("rect");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [history, setHistory] = useState<MaskRegion[][]>([]);
  const [focusLabelId, setFocusLabelId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = useObjectUrl(image.blob);
  const stageRef = useRef<HTMLDivElement>(null);
  const fitSize = useFitSize(stageRef, image.width, image.height);
  const wrapRef = useRef<HTMLDivElement>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const masksRef = useRef(masks);
  masksRef.current = masks;
  const drawShapeRef = useRef(drawShape);
  drawShapeRef.current = drawShape;
  const initialRef = useRef({
    title: card?.title ?? "",
    prompt: card?.prompt ?? "说出被遮住的结构",
    masks: card?.masks ? copyMasks(card.masks) : [],
    tagsText: card?.tags.join("，") ?? "",
    difficulty: card?.difficulty ?? 1,
  });

  const dirty = useMemo(() => {
    if (resetProgress) return true;
    return (
      JSON.stringify({
        title,
        prompt,
        masks,
        tagsText,
        difficulty,
      }) !== JSON.stringify(initialRef.current)
    );
  }, [title, prompt, masks, tagsText, difficulty, resetProgress]);

  useModalLayer("mask-editor", () => onCancel(dirty));

  const getNormalized = useCallback((clientX: number, clientY: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: clamp((clientX - rect.left) / rect.width, 0, 1),
      y: clamp((clientY - rect.top) / rect.height, 0, 1),
    };
  }, []);

  const pushHistory = useCallback((snapshot: MaskRegion[]) => {
    setHistory((previous) => [
      ...previous.slice(-(20 - 1)),
      copyMasks(snapshot),
    ]);
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || event.pointerId !== interaction.pointerId) return;
      event.preventDefault();
      const point = getNormalized(event.clientX, event.clientY);
      if (interaction.kind === "draw") {
        setDraft(
          normalizeBox(
            interaction.start.x,
            interaction.start.y,
            point.x,
            point.y,
          ),
        );
        return;
      }
      if (interaction.kind === "move") {
        const moved = moveMask(
          interaction.startMask,
          point.x - interaction.start.x,
          point.y - interaction.start.y,
        );
        setMasks(
          interaction.snapshot.map((mask) =>
            mask.id === moved.id ? moved : mask,
          ),
        );
        return;
      }
      const width = clamp(
        interaction.startMask.w + (point.x - interaction.start.x),
        MIN_MASK_EDGE,
        Math.max(MIN_MASK_EDGE, 1 - interaction.startMask.x),
      );
      const height = clamp(
        interaction.startMask.h + (point.y - interaction.start.y),
        MIN_MASK_EDGE,
        Math.max(MIN_MASK_EDGE, 1 - interaction.startMask.y),
      );
      const resized = clampMaskRegion({
        ...interaction.startMask,
        w: roundMaskValue(width),
        h: roundMaskValue(height),
      });
      setMasks(
        interaction.snapshot.map((mask) =>
          mask.id === resized.id ? resized : mask,
        ),
      );
    };

    const onUp = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || event.pointerId !== interaction.pointerId) return;
      interactionRef.current = null;
      const point = getNormalized(event.clientX, event.clientY);

      if (interaction.kind === "draw") {
        setDraft(null);
        const box = normalizeBox(
          interaction.start.x,
          interaction.start.y,
          point.x,
          point.y,
        );
        if (
          box.w < 0.01 ||
          box.h < 0.01 ||
          box.w < MIN_MASK_EDGE ||
          box.h < MIN_MASK_EDGE
        ) {
          return;
        }
        const mask = createMaskRegion(
          newId("mask"),
          box,
          drawShapeRef.current,
        );
        pushHistory(interaction.snapshot);
        setMasks([...interaction.snapshot, mask]);
        setSelectedId(mask.id);
        setFocusLabelId(mask.id);
        setError(null);
        return;
      }

      let finalMask: MaskRegion;
      if (interaction.kind === "move") {
        finalMask = moveMask(
          interaction.startMask,
          point.x - interaction.start.x,
          point.y - interaction.start.y,
        );
      } else {
        const width = clamp(
          interaction.startMask.w + (point.x - interaction.start.x),
          MIN_MASK_EDGE,
          Math.max(MIN_MASK_EDGE, 1 - interaction.startMask.x),
        );
        const height = clamp(
          interaction.startMask.h + (point.y - interaction.start.y),
          MIN_MASK_EDGE,
          Math.max(MIN_MASK_EDGE, 1 - interaction.startMask.y),
        );
        finalMask = clampMaskRegion({
          ...interaction.startMask,
          w: roundMaskValue(width),
          h: roundMaskValue(height),
        });
      }
      if (
        JSON.stringify(finalMask) !==
        JSON.stringify(interaction.startMask)
      ) {
        pushHistory(interaction.snapshot);
      }
      setMasks(
        interaction.snapshot.map((mask) =>
          mask.id === finalMask.id ? finalMask : mask,
        ),
      );
    };

    const onCancelPointer = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || event.pointerId !== interaction.pointerId) return;
      interactionRef.current = null;
      setMasks(interaction.snapshot);
      setDraft(null);
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancelPointer);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancelPointer);
    };
  }, [getNormalized, pushHistory]);

  const beginDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (interactionRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (masksRef.current.length >= MAX_MASK_COUNT) {
      setError(`最多 ${MAX_MASK_COUNT} 个遮罩。`);
      return;
    }
    event.preventDefault();
    const point = getNormalized(event.clientX, event.clientY);
    setSelectedId(null);
    setFocusLabelId(null);
    setDraft({ x: point.x, y: point.y, w: 0, h: 0 });
    interactionRef.current = {
      kind: "draw",
      pointerId: event.pointerId,
      start: point,
      snapshot: masksRef.current,
    };
  };

  const beginMove = (
    event: ReactPointerEvent<HTMLDivElement>,
    mask: MaskRegion,
  ) => {
    if (interactionRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(mask.id);
    setFocusLabelId(null);
    const point = getNormalized(event.clientX, event.clientY);
    interactionRef.current = {
      kind: "move",
      pointerId: event.pointerId,
      start: point,
      startMask: mask,
      snapshot: masksRef.current,
    };
  };

  const beginResize = (
    event: ReactPointerEvent<HTMLSpanElement>,
    mask: MaskRegion,
  ) => {
    if (interactionRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(mask.id);
    setFocusLabelId(null);
    const point = getNormalized(event.clientX, event.clientY);
    interactionRef.current = {
      kind: "resize",
      pointerId: event.pointerId,
      start: point,
      startMask: mask,
      snapshot: masksRef.current,
    };
  };

  const updateMask = (id: string, patch: Partial<MaskRegion>) => {
    setMasks((previous) =>
      previous.map((mask) => (mask.id === id ? { ...mask, ...patch } : mask)),
    );
  };

  const deleteMask = (id: string) => {
    pushHistory(masksRef.current);
    setMasks((previous) => previous.filter((mask) => mask.id !== id));
    setSelectedId((previous) => (previous === id ? null : previous));
    setFocusLabelId((previous) => (previous === id ? null : previous));
    setError(null);
  };

  const changeShape = (id: string, shape: MaskShape) => {
    pushHistory(masksRef.current);
    updateMask(id, { shape });
  };

  const undo = () => {
    const snapshot = history[history.length - 1];
    if (!snapshot) return;
    setHistory((previous) => previous.slice(0, -1));
    setMasks(copyMasks(snapshot));
    setSelectedId((current) =>
      snapshot.some((mask) => mask.id === current) ? current : null,
    );
  };

  const parseTags = () =>
    Array.from(
      new Set(
        tagsText
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 30),
      ),
    );

  const save = async () => {
    if (saving) return;
    if (!title.trim()) {
      setError("请填写卡片标题。");
      return;
    }
    const maskError = validateMasks(masks);
    if (maskError) {
      setError(maskError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        title: title.trim(),
        prompt: prompt.trim() || "说出被遮住的结构",
        masks: copyMasks(masks),
        tags: parseTags(),
        difficulty,
        resetProgress,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败，请重试。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="overlay mask-editor"
      role="dialog"
      aria-modal="true"
      aria-label={card ? "编辑图片卡" : "新建图片卡"}
      data-testid="mask-editor"
    >
      <header className="mask-editor-head">
        <button
          type="button"
          className="icon-button"
          onClick={() => onCancel(dirty)}
          aria-label="关闭编辑器"
          data-testid="editor-close"
        >
          <IconX size={20} />
        </button>
        <div className="mask-editor-title">
          <span className="eyebrow">IMAGE OCCLUSION</span>
          <h2>{card ? "编辑图片卡" : "新建图片卡"}</h2>
        </div>
        <button
          type="button"
          className="btn-primary mask-save"
          onClick={() => void save()}
          disabled={saving}
          data-testid="editor-save"
        >
          <IconCheck size={16} />
          {saving ? "保存中…" : "保存"}
        </button>
      </header>

      <div className="mask-editor-body">
        <div className="mask-editor-stage">
          <div className="mask-toolbar">
            <div className="segmented" role="group" aria-label="遮罩形状">
              <button
                type="button"
                className={drawShape === "rect" ? "is-active" : ""}
                onClick={() => setDrawShape("rect")}
                aria-pressed={drawShape === "rect"}
                data-testid="shape-rect"
              >
                矩形
              </button>
              <button
                type="button"
                className={drawShape === "ellipse" ? "is-active" : ""}
                onClick={() => setDrawShape("ellipse")}
                aria-pressed={drawShape === "ellipse"}
                data-testid="shape-ellipse"
              >
                椭圆
              </button>
            </div>
            <span className="mask-count">
              遮罩 {masks.length}/{MAX_MASK_COUNT}
            </span>
            <button
              type="button"
              className="icon-button"
              onClick={undo}
              disabled={history.length === 0}
              aria-label="撤销上一步遮罩操作"
              title="撤销"
              data-testid="editor-undo"
            >
              <IconUndo size={17} />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => selectedId && deleteMask(selectedId)}
              disabled={!selectedId}
              aria-label="删除选中的遮罩"
              title="删除选中"
              data-testid="editor-delete-mask"
            >
              <IconTrash size={17} />
            </button>
          </div>

          <div className="mask-stage" ref={stageRef}>
            {url ? (
              <div
                className="mask-image-wrap is-editing"
                ref={wrapRef}
                onPointerDown={beginDraw}
                style={
                  fitSize
                    ? { width: fitSize.width, height: fitSize.height }
                    : { visibility: "hidden" }
                }
              >
                <img src={url} alt={title || "待编辑的图片"} draggable={false} />
                <div className="mask-layer">
                  {masks.map((mask, index) => {
                    const selected = selectedId === mask.id;
                    return (
                      <div
                        key={mask.id}
                        className={`mask-block mask-${mask.shape}${
                          selected ? " is-selected" : ""
                        }`}
                        style={{
                          left: `${mask.x * 100}%`,
                          top: `${mask.y * 100}%`,
                          width: `${mask.w * 100}%`,
                          height: `${mask.h * 100}%`,
                        }}
                        role="button"
                        tabIndex={-1}
                        aria-label={`遮罩 ${index + 1}${
                          mask.label ? `：${mask.label}` : ""
                        }`}
                        onPointerDown={(event) => beginMove(event, mask)}
                      >
                        <span className="mask-number">{index + 1}</span>
                        {selected && (
                          <span
                            className="mask-resize"
                            role="button"
                            aria-label="拖动调整遮罩大小"
                            onPointerDown={(event) =>
                              beginResize(event, mask)
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                  {draft && (
                    <div
                      className={`mask-draft mask-${drawShape}`}
                      style={{
                        left: `${Math.min(draft.x, draft.x + draft.w) * 100}%`,
                        top: `${Math.min(draft.y, draft.y + draft.h) * 100}%`,
                        width: `${draft.w * 100}%`,
                        height: `${draft.h * 100}%`,
                      }}
                    />
                  )}
                </div>
                {masks.length === 0 && !draft && (
                  <div className="mask-stage-hint">
                    <IconImage size={18} />
                    在图片上拖动，画出第一个遮罩
                  </div>
                )}
              </div>
            ) : (
              <div className="missing-image">
                <IconX size={26} />
                <p>无法显示图片。</p>
              </div>
            )}
          </div>
        </div>

        <div className="mask-editor-form">
          {error && (
            <div className="inline-error" role="alert" data-testid="editor-error">
              <p>{error}</p>
            </div>
          )}

          <label className="field">
            <span>标题</span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：上肢主要神经"
              maxLength={200}
              data-testid="editor-title"
            />
          </label>

          <label className="field">
            <span>提示语</span>
            <input
              type="text"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="说出被遮住的结构"
              maxLength={500}
              data-testid="editor-prompt"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>标签（逗号分隔）</span>
              <input
                type="text"
                value={tagsText}
                onChange={(event) => setTagsText(event.target.value)}
                placeholder="解剖，神经"
                maxLength={600}
                data-testid="editor-tags"
              />
            </label>
            <label className="field field-narrow">
              <span>难度</span>
              <select
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(
                    Number(event.target.value) as 1 | 2 | 3,
                  )
                }
              >
                {([1, 2, 3] as const).map((level) => (
                  <option key={level} value={level}>
                    {DIFFICULTY_LABELS[level]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mask-list-head">
            <span>遮罩与答案</span>
            <small>拖动遮罩可移动，右下角手柄可调整大小</small>
          </div>
          {masks.length === 0 ? (
            <p className="empty-hint">
              还没有遮罩。在图片上拖出一个矩形或椭圆，然后填写答案标签。
            </p>
          ) : (
            <div className="mask-list">
              {masks.map((mask, index) => (
                <div
                  key={mask.id}
                  className={`mask-row${
                    selectedId === mask.id ? " is-selected" : ""
                  }`}
                  onClick={() => setSelectedId(mask.id)}
                >
                  <div className="mask-row-head">
                    <span className="mask-num">{index + 1}</span>
                    <input
                      type="text"
                      value={mask.label}
                      onChange={(event) =>
                        updateMask(mask.id, { label: event.target.value })
                      }
                      onFocus={() => {
                        setSelectedId(mask.id);
                        if (focusLabelId === mask.id) setFocusLabelId(null);
                      }}
                      placeholder="答案标签（必填）"
                      aria-label={`遮罩 ${index + 1} 的答案标签`}
                      maxLength={200}
                      autoFocus={focusLabelId === mask.id}
                      data-testid={`mask-label-${index}`}
                    />
                    <button
                      type="button"
                      className="icon-button icon-button-danger"
                      onClick={(event) => {
                        event.stopPropagation();
                        deleteMask(mask.id);
                      }}
                      aria-label={`删除遮罩 ${index + 1}`}
                      title="删除遮罩"
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>
                  <div className="mask-row-sub">
                    <select
                      value={mask.shape}
                      onChange={(event) =>
                        changeShape(mask.id, event.target.value as MaskShape)
                      }
                      aria-label={`遮罩 ${index + 1} 的形状`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <option value="rect">矩形</option>
                      <option value="ellipse">椭圆</option>
                    </select>
                    <input
                      type="text"
                      value={mask.note ?? ""}
                      onChange={(event) =>
                        updateMask(mask.id, {
                          note: event.target.value || undefined,
                        })
                      }
                      onClick={(event) => event.stopPropagation()}
                      placeholder="备注（可选）"
                      aria-label={`遮罩 ${index + 1} 的备注`}
                      maxLength={1000}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {card && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={resetProgress}
                onChange={(event) => setResetProgress(event.target.checked)}
              />
              <span>保存时重置这张卡的 FSRS 进度（设为新卡）</span>
            </label>
          )}

          <p className="editor-footnote">
            {card
              ? "修改遮罩/标签不会自动重置 FSRS；需要时请勾选上面的选项。"
              : "图片只保存在本机。请确认已去除患者可识别信息。"}
          </p>
        </div>
      </div>
    </div>
  );
}
