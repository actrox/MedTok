"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ABG_REFERENCE_RANGES } from "@/lib/drills/formulas";
import { generateDrill } from "@/lib/drills";
import { formatDue, previewIntervals } from "@/lib/fsrs";
import { newSeed } from "@/lib/ids";
import {
  DIFFICULTY_LABELS,
  RATING_LABELS,
  type DrillInstance,
  type DrillTemplate,
  type RatingValue,
  type ReviewDetail,
  type ReviewItem,
} from "@/lib/schema";
import {
  IconCheck,
  IconFlag,
  IconPause,
  IconSkip,
  IconX,
} from "./icons";
import { SafeMarkdown } from "./SafeMarkdown";

export interface DrillFeedCardProps {
  item: ReviewItem;
  template: DrillTemplate;
  active: boolean;
  keyboardEnabled: boolean;
  busy: boolean;
  retention: number;
  showIntervals: boolean;
  onRate: (
    rating: RatingValue,
    detail: ReviewDetail,
    elapsedMs: number,
    correct: boolean,
  ) => void;
  onSkip: () => void;
  onFlag: () => void;
  onPause: () => void;
}

interface GeneratedState {
  instance: DrillInstance | null;
  error: string | null;
}

function generate(template: DrillTemplate): GeneratedState {
  const seed = newSeed();
  try {
    return { instance: generateDrill(template, seed), error: null };
  } catch (caught) {
    return {
      instance: null,
      error:
        caught instanceof Error ? caught.message : "题目生成失败，请重试。",
    };
  }
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function DrillFeedCard({
  item,
  template,
  active,
  keyboardEnabled,
  busy,
  retention,
  showIntervals,
  onRate,
  onSkip,
  onFlag,
  onPause,
}: DrillFeedCardProps) {
  const [generated, setGenerated] = useState<GeneratedState>(() =>
    generate(template),
  );
  const [selected, setSelected] = useState<number | null>(null);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (active && selected === null) startedAtRef.current = Date.now();
  }, [active, selected]);

  const instance = generated.instance;
  const previews = useMemo(
    () => previewIntervals(item, Date.now(), retention),
    [item, retention],
  );
  const answered = selected !== null;
  const correct = Boolean(
    instance && selected !== null && selected === instance.answerIndex,
  );
  const suggested: RatingValue = correct ? 3 : 1;

  useEffect(() => {
    if (!keyboardEnabled || answered) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      const index = ["1", "2", "3", "4"].indexOf(event.key);
      if (index >= 0) {
        event.preventDefault();
        setSelected(index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboardEnabled, answered]);

  const retry = () => {
    setGenerated(generate(template));
    setSelected(null);
  };

  const rate = (rating: RatingValue) => {
    if (!instance || selected === null || busy) return;
    const detail: ReviewDetail = {
      kind: "drill",
      templateId: template.id,
      seed: instance.seed,
      generatorVersion: instance.generatorVersion,
      prompt: instance.prompt,
      fields: instance.fields,
      question: instance.question,
      options: instance.options,
      selectedIndex: selected,
      answerIndex: instance.answerIndex,
      explanation: instance.explanation,
    };
    onRate(
      rating,
      detail,
      Math.max(0, Date.now() - startedAtRef.current),
      selected === instance.answerIndex,
    );
  };

  const ratingClass = (rating: RatingValue) => {
    if (rating === 1) return "rating-again";
    if (rating === 2) return "rating-hard";
    if (rating === 3) return "rating-good";
    return "rating-easy";
  };

  const reviewedLabel = template.reviewedBy
    ? `已审核 · ${template.reviewedBy}${
        template.reviewedAt ? ` · ${template.reviewedAt}` : ""
      }`
    : "示例 · 待临床审核";

  return (
    <article
      className="feed-card drill-card"
      data-testid={active ? "feed-card" : undefined}
      data-card-id={template.id}
      aria-hidden={!active}
    >
      <div className="feed-card-head">
        <div className="feed-meta">
          <span className="source-pill is-drill">ABG</span>
          <span className="tag-chip">判读</span>
          <span
            className={`review-badge${template.reviewedBy ? " is-reviewed" : ""}`}
            title={reviewedLabel}
          >
            {template.reviewedBy ? "已审核" : "示例"}
          </span>
          <span
            className="difficulty"
            title={`难度：${DIFFICULTY_LABELS[template.level]}`}
            aria-label={`难度 ${DIFFICULTY_LABELS[template.level]}`}
          >
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={level <= template.level ? "is-on" : ""}
                aria-hidden="true"
              />
            ))}
          </span>
        </div>
        <div className="feed-head-actions">
          <button
            type="button"
            className="icon-button"
            onClick={onFlag}
            aria-label="标记内容有问题"
            title="标记问题"
          >
            <IconFlag size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onPause}
            aria-label="暂停这个判读模板"
            title="暂停"
          >
            <IconPause size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onSkip}
            aria-label="跳过这道题"
            title="跳过（仅本次）"
            data-testid={active ? "skip-card" : undefined}
          >
            <IconSkip size={17} />
          </button>
        </div>
      </div>

      <div className="drill-scroll">
        <div className="drill-heading">
          <h2>{template.title}</h2>
          <p className="drill-subtitle">
            {reviewedLabel} · 模板 v{template.version} · 生成器 v
            {template.generatorVersion}
          </p>
        </div>

        {!instance || !instance.fields ? (
          <div className="inline-error" role="alert">
            <p>{generated.error ?? "题目生成失败。"}</p>
            <button type="button" className="btn-primary" onClick={retry}>
              换一个随机种子重试
            </button>
            <button type="button" className="btn-text" onClick={onSkip}>
              跳过本次
            </button>
          </div>
        ) : (
          <>
            <p className="drill-prompt">{instance.prompt}</p>
            <div className="lab-grid" aria-label="检验值">
              {instance.fields.map((field) => (
                <div className="lab-item" key={field.label}>
                  <span>{field.label}</span>
                  <strong>{field.value}</strong>
                </div>
              ))}
            </div>
            <p className="range-note">
              参考范围：pH {ABG_REFERENCE_RANGES.ph[0]}–
              {ABG_REFERENCE_RANGES.ph[1]}，PaCO₂ {ABG_REFERENCE_RANGES.paco2[0]}–
              {ABG_REFERENCE_RANGES.paco2[1]} mmHg，HCO₃⁻{" "}
              {ABG_REFERENCE_RANGES.hco3[0]}–{ABG_REFERENCE_RANGES.hco3[1]}{" "}
              mmol/L；以所在机构为准。
            </p>

            <h3 className="drill-question">{instance.question}</h3>
            <div className="drill-options" role="group" aria-label="选项">
              {instance.options.map((option, index) => {
                const isSelected = selected === index;
                const isAnswer = answered && index === instance.answerIndex;
                const isWrong = isSelected && !correct;
                return (
                  <button
                    key={option}
                    type="button"
                    className={`drill-option${
                      isAnswer ? " is-correct" : ""
                    }${isWrong ? " is-wrong" : ""}`}
                    onClick={() => {
                      if (selected === null) setSelected(index);
                    }}
                    disabled={answered}
                    data-testid={active ? `drill-option-${index}` : undefined}
                    data-correct={isAnswer ? "true" : undefined}
                  >
                    <span className="option-letter">
                      {OPTION_LETTERS[index]}
                    </span>
                    <span className="option-text">{option}</span>
                    {isAnswer && <IconCheck size={16} />}
                    {isWrong && <IconX size={16} />}
                  </button>
                );
              })}
            </div>

            {answered && (
              <>
                <div
                  className={`answer-banner ${correct ? "is-correct" : "is-wrong"}`}
                  data-testid={active ? "drill-feedback" : undefined}
                >
                  {correct ? <IconCheck size={18} /> : <IconX size={18} />}
                  <div>
                    <strong>
                      {correct ? "回答正确" : "回答错误"}
                    </strong>
                    <p>
                      正确答案：
                      {instance.options[instance.answerIndex]}
                    </p>
                  </div>
                </div>

                <details className="explanation-details">
                  <summary>查看逐步解析</summary>
                  <div className="explanation-panel">
                    <SafeMarkdown>{instance.explanation}</SafeMarkdown>
                  </div>
                </details>

                <details className="sources">
                  <summary>参考来源</summary>
                  <ul>
                    {instance.references.map((reference) => (
                      <li key={reference}>{reference}</li>
                    ))}
                  </ul>
                </details>

                <div
                  className="rating-panel"
                  data-testid={active ? "rating-panel" : undefined}
                >
                  <div className="rating-head">
                    <span className="eyebrow">SELF RATING</span>
                    <p>
                      建议：{RATING_LABELS[suggested]}
                      （{correct ? "答对" : "答错"}
                      ，可改为你自己认为合适的评分）
                    </p>
                  </div>
                  <div className="rating-buttons">
                    {([1, 2, 3, 4] as RatingValue[]).map((rating) => (
                      <button
                        key={rating}
                        type="button"
                        className={`rating-button ${ratingClass(rating)}${
                          rating === suggested ? " is-suggested" : ""
                        }`}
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
                  <p className="rating-foot">
                    仅供医学教育；判读与参考范围以所在机构为准。
                    <span className="due-text">
                      复习状态：{item.srs.state === 0 ? "新题" : formatDue(item.due)}
                    </span>
                  </p>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </article>
  );
}
