"use client";

import { longestPathSteps } from "@/lib/cases/engine";
import {
  CASE_SOURCE_LABELS,
  DIFFICULTY_LABELS,
  type CaseDef,
  type CaseSession,
  type ReviewItem,
} from "@/lib/schema";
import {
  IconCase,
  IconClock,
  IconFlag,
  IconPause,
  IconPlay,
  IconShield,
  IconSkip,
} from "./icons";

export interface CaseCoverCardProps {
  item: ReviewItem;
  caseDef: CaseDef;
  inProgress: CaseSession | null;
  active: boolean;
  busy: boolean;
  onStart: () => void;
  onSkip: () => void;
  onFlag: () => void;
  onPause: () => void;
}

function reviewLabel(caseDef: CaseDef): string {
  if (caseDef.reviewedBy) return "已审核";
  if (caseDef.source === "starter") return "示例";
  return "未审核";
}

export function CaseCoverCard({
  item,
  caseDef,
  inProgress,
  active,
  busy,
  onStart,
  onSkip,
  onFlag,
  onPause,
}: CaseCoverCardProps) {
  const reviewed = Boolean(caseDef.reviewedBy);
  const totalSteps = longestPathSteps(caseDef);
  const progress = inProgress
    ? Math.min(1, inProgress.path.length / Math.max(1, totalSteps))
    : 0;
  const buttonLabel = inProgress ? "继续病例" : "开始病例";

  return (
    <article
      className="feed-card case-cover"
      data-testid={active ? "feed-card" : undefined}
      data-case-id={caseDef.id}
      aria-hidden={!active}
    >
      <div className="feed-card-head">
        <div className="feed-meta">
          <span className="source-pill is-case">{CASE_SOURCE_LABELS[caseDef.source]}</span>
          <span className="tag-chip">{caseDef.specialty}</span>
          <span
            className={`review-badge${reviewed ? " is-reviewed" : ""}`}
          >
            {reviewLabel(caseDef)}
          </span>
          <span
            className="difficulty"
            title={`难度：${DIFFICULTY_LABELS[caseDef.difficulty]}`}
            aria-label={`难度 ${DIFFICULTY_LABELS[caseDef.difficulty]}`}
          >
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={level <= caseDef.difficulty ? "is-on" : ""}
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
            aria-label="标记病例有问题"
            title="标记问题"
          >
            <IconFlag size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onPause}
            aria-label="暂停这个病例"
            title="暂停"
          >
            <IconPause size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onSkip}
            aria-label="跳过这个病例"
            title="跳过（仅本次）"
            data-testid={active ? "skip-card" : undefined}
          >
            <IconSkip size={17} />
          </button>
        </div>
      </div>

      <div className="case-cover-body">
        <div className="case-cover-art" aria-hidden="true">
          <IconCase size={84} />
          <span>CLINICAL CASE</span>
        </div>

        <div className="case-cover-title">
          <span className="eyebrow">CASE · {caseDef.specialty}</span>
          <h2>{caseDef.title}</h2>
          <p className="case-chief">
            {caseDef.chiefComplaint ?? caseDef.summary ?? "逐步完成临床决策，查看评分与解析。"}
          </p>
        </div>

        <ul className="case-cover-meta">
          <li>
            <IconClock size={16} />
            <span>预计 {caseDef.estimatedMinutes} 分钟</span>
          </li>
          <li>
            <IconShield size={16} />
            <span>满分 {caseDef.maxScore}</span>
          </li>
          <li>
            <span>{caseDef.objectives.length} 个学习目标</span>
          </li>
          <li>
            <span>v{caseDef.version}</span>
          </li>
        </ul>

        {inProgress && (
          <div className="case-progress">
            <div className="case-progress-head">
              <span>进行中</span>
              <span>
                第 {inProgress.path.length} / {totalSteps} 步
              </span>
            </div>
            <div className="progress-track" aria-hidden="true">
              <i style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}

        <ul className="case-objectives">
          {caseDef.objectives.map((objective) => (
            <li key={objective.id}>
              <span aria-hidden="true">·</span>
              {objective.title}
            </li>
          ))}
        </ul>

        <p className="case-disclaimer">{caseDef.disclaimer}</p>
      </div>

      <div className="case-cover-actions">
        <button
          type="button"
          className="btn-primary case-start-button"
          onClick={onStart}
          disabled={busy}
          data-testid={active ? "start-case" : undefined}
        >
          <IconPlay size={16} />
          {busy ? "准备病例…" : buttonLabel}
        </button>
        <span className="due-text">
          {item.srs.state === 0 ? "新病例" : "到期复习"}
        </span>
      </div>
    </article>
  );
}
