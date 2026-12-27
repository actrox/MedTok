"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  abandonCaseSession,
  completeCaseSession,
  saveCaseSession,
} from "@/lib/db-actions";
import {
  advanceInfo,
  findNode,
  longestPathSteps,
  objectiveResults,
  pathReview,
  selectChoice,
  suggestedRatingForCase,
} from "@/lib/cases/engine";
import { formatClock } from "@/lib/time";
import {
  DIFFICULTY_LABELS,
  RATING_LABELS,
  type CaseChoice,
  type CaseDef,
  type CaseNode,
  type CaseSession,
  type RatingValue,
} from "@/lib/schema";
import { useModalLayer } from "@/lib/useModalLayer";
import { ConfirmDialog } from "./ConfirmDialog";
import { SafeMarkdown } from "./SafeMarkdown";
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconInfo,
  IconX,
} from "./icons";

export interface CasePlayerProps {
  caseDef: CaseDef;
  initialSession: CaseSession;
  onClose: (message?: string) => void;
  onCompleted: (session: CaseSession, rating: RatingValue) => void;
}

interface FeedbackState {
  decisionNode: CaseNode;
  choice: CaseChoice;
  targetNode: CaseNode;
}

export function CasePlayer({
  caseDef,
  initialSession,
  onClose,
  onCompleted,
}: CasePlayerProps) {
  const [session, setSession] = useState(initialSession);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [, setTick] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(
    Math.max(0, Date.now() - initialSession.startedAt),
  );
  const startedAtRef = useRef(initialSession.startedAt);

  useModalLayer("case-player", () => {
    onClose("进度已保存，可从病例卡继续。");
  });

  useEffect(() => {
    startedAtRef.current = initialSession.startedAt;
    const timer = setInterval(() => {
      setTick((value) => value + 1);
      setElapsedMs(Math.max(0, Date.now() - startedAtRef.current));
    }, 1000);
    return () => clearInterval(timer);
  }, [initialSession.startedAt]);

  const currentNode = findNode(caseDef, session.currentNodeId);
  const totalSteps = useMemo(() => longestPathSteps(caseDef), [caseDef]);
  const progress = Math.min(1, session.path.length / Math.max(1, totalSteps));
  const reviewed = Boolean(caseDef.reviewedBy);
  const reviewLabel = reviewed
    ? `未核验 · 文件声明审核人${caseDef.reviewedBy ? ` · ${caseDef.reviewedBy}` : ""}${
        caseDef.reviewedAt ? ` · ${caseDef.reviewedAt}` : ""
      }`
    : caseDef.source === "starter"
      ? "示例 · 待临床审核"
      : "未审核（谨慎使用）";

  const persistInfo = async () => {
    if (!currentNode || currentNode.type !== "info" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = advanceInfo(session, caseDef, Date.now());
      await saveCaseSession(next);
      setSession(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存进度失败。");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (choiceId: string) => {
    if (!currentNode || currentNode.type !== "decision" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = selectChoice(session, caseDef, choiceId, Date.now());
      await saveCaseSession(outcome.session);
      setSession(outcome.session);
      setFeedback({
        decisionNode: currentNode,
        choice: outcome.choice,
        targetNode: outcome.nextNode,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存选择失败。");
    } finally {
      setBusy(false);
    }
  };

  const complete = async (rating: RatingValue) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const elapsed = Math.max(
        0,
        Date.now() - (session.startedAt || startedAtRef.current),
      );
      const result = await completeCaseSession({
        sessionId: session.id,
        rating,
        elapsedMs: elapsed,
        now: Date.now(),
      });
      onCompleted(result.session, rating);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "完成病例失败。");
      setBusy(false);
    }
  };

  const abandon = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await abandonCaseSession(session.id, Date.now());
      onClose("已放弃本次病例。");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "放弃失败。");
      setBusy(false);
      setConfirmAbandon(false);
    }
  };

  const requestExit = () => {
    onClose("进度已保存，可从病例卡继续。");
  };

  const renderData = (node: CaseNode) =>
    node.data && node.data.length > 0 ? (
      <div className="lab-grid case-data" aria-label="病例数据">
        {node.data.map((field) => (
          <div className="lab-item" key={field.label}>
            <span>{field.label}</span>
            <strong>{field.value}</strong>
          </div>
        ))}
      </div>
    ) : null;

  const ratingClass = (rating: RatingValue) => {
    if (rating === 1) return "rating-again";
    if (rating === 2) return "rating-hard";
    if (rating === 3) return "rating-good";
    return "rating-easy";
  };

  return (
    <div
      className="overlay case-player"
      role="dialog"
      aria-modal="true"
      aria-label={caseDef.title}
      data-testid="case-player"
    >
      <header className="case-player-head">
        <button
          type="button"
          className="icon-button"
          onClick={requestExit}
          aria-label="退出病例（保留进度）"
          title="退出并保留进度"
          data-testid="case-exit"
        >
          <IconX size={20} />
        </button>
        <div className="case-player-title">
          <span className="eyebrow">
            {caseDef.specialty} · v{caseDef.version} · {reviewLabel}
          </span>
          <h2>{caseDef.title}</h2>
        </div>
        <div className="case-timer" aria-label={`已用时 ${formatClock(elapsedMs)}`}>
          <IconClock size={15} />
          <span>{formatClock(elapsedMs)}</span>
        </div>
      </header>

      <div className="case-progress-line">
        <div className="case-progress-text">
          <span>
            第 {Math.min(session.path.length, totalSteps)} / {totalSteps} 步
          </span>
          <span>
            {DIFFICULTY_LABELS[caseDef.difficulty]} · 满分 {session.maxScore}
          </span>
        </div>
        <div className="progress-track" aria-hidden="true">
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      </div>

      <div className="case-player-body">
        {!currentNode ? (
          <div className="inline-error">
            <p>找不到当前病例节点，病例可能已更新或损坏。</p>
            <button type="button" className="btn-primary" onClick={requestExit}>
              返回病例流
            </button>
          </div>
        ) : feedback ? (
          <section className="case-step case-feedback" data-testid="case-feedback">
            <span className="eyebrow">STEP FEEDBACK</span>
            <h3>{feedback.decisionNode.title ?? "本步反馈"}</h3>
            <div className="chosen-choice">
              <span>你的选择</span>
              <strong>{feedback.choice.label}</strong>
              {typeof feedback.choice.score === "number" && (
                <em
                  className={
                    feedback.choice.score >= 0 ? "is-positive" : "is-negative"
                  }
                >
                  得分 {feedback.choice.score >= 0 ? "+" : ""}
                  {feedback.choice.score}
                </em>
              )}
            </div>
            {feedback.choice.feedback && (
              <SafeMarkdown>{feedback.choice.feedback}</SafeMarkdown>
            )}
            {feedback.decisionNode.explanation && (
              <SafeMarkdown>{feedback.decisionNode.explanation}</SafeMarkdown>
            )}
            <div className="case-feedback-next">
              <span className="eyebrow">NEXT</span>
              <p>
                下一步：{feedback.targetNode.title ?? "继续"}
              </p>
            </div>
            <div className="case-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => setFeedback(null)}
                data-testid="case-continue-after-feedback"
              >
                继续
                <IconChevronRight size={16} />
              </button>
              <button
                type="button"
                className="btn-text"
                onClick={requestExit}
              >
                先退出，稍后继续
              </button>
            </div>
          </section>
        ) : currentNode.type === "ending" ? (
          <EndingView
            caseDef={caseDef}
            session={session}
            busy={busy}
            onRate={complete}
            ratingClass={ratingClass}
          />
        ) : (
          <section
            className={`case-step case-${currentNode.type}`}
            data-testid={
              currentNode.type === "decision" ? "case-decision" : "case-info"
            }
          >
            <div className="case-node-head">
              <span className="eyebrow">
                {currentNode.type === "decision" ? "DECISION" : "INFORMATION"}
              </span>
              <h3>{currentNode.title ?? "病例信息"}</h3>
            </div>
            <SafeMarkdown>{currentNode.body}</SafeMarkdown>
            {renderData(currentNode)}
            {currentNode.explanation && (
              <div className="case-explanation">
                <SafeMarkdown>{currentNode.explanation}</SafeMarkdown>
              </div>
            )}

            {currentNode.type === "info" ? (
              <div className="case-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void persistInfo()}
                  disabled={busy}
                  data-testid="case-continue"
                >
                  继续
                  <IconChevronRight size={16} />
                </button>
              </div>
            ) : (
              <>
                <div className="case-choices" role="group" aria-label="选择一个处置">
                  {(currentNode.choices ?? []).map((choice, index) => (
                    <button
                      key={choice.id}
                      type="button"
                      className="case-choice"
                      onClick={() => void choose(choice.id)}
                      disabled={busy}
                      data-testid="case-choice"
                      data-choice-id={choice.id}
                    >
                      <span className="case-choice-index">
                        {String.fromCharCode(65 + index)}
                      </span>
                      <span>{choice.label}</span>
                    </button>
                  ))}
                </div>
                <p className="case-safety-note">
                  <IconInfo size={14} />
                  本例为虚构教学病例，不构成诊疗建议；评分用于学习反馈。
                </p>
              </>
            )}
          </section>
        )}

        {error && (
          <div className="inline-error" role="alert" data-testid="case-error">
            <p>{error}</p>
            <button
              type="button"
              className="btn-text"
              onClick={() => setError(null)}
            >
              知道了
            </button>
          </div>
        )}
      </div>

      <footer className="case-player-foot">
        <button
          type="button"
          className="btn-text btn-abandon"
          onClick={() => setConfirmAbandon(true)}
          disabled={busy}
          data-testid="case-abandon"
        >
          放弃本次病例
        </button>
        <span className="case-foot-note">
          {feedback ? "已保存选择" : "每一步都会保存在本机"}
        </span>
      </footer>

      {confirmAbandon && (
        <ConfirmDialog
          title="放弃本次病例？"
          message="本次会话不会写入 FSRS；已走的步骤会丢弃，但病例本身保留，之后可以重玩。"
          confirmLabel="放弃本次"
          cancelLabel="继续病例"
          danger
          busy={busy}
          onConfirm={() => void abandon()}
          onCancel={() => setConfirmAbandon(false)}
          testId="confirm-abandon"
        />
      )}
    </div>
  );
}

function EndingView({
  caseDef,
  session,
  busy,
  onRate,
  ratingClass,
}: {
  caseDef: CaseDef;
  session: CaseSession;
  busy: boolean;
  onRate: (rating: RatingValue) => void;
  ratingClass: (rating: RatingValue) => string;
}) {
  const node = findNode(caseDef, session.currentNodeId);
  const ratio = session.maxScore > 0 ? session.score / session.maxScore : 0;
  const suggested = suggestedRatingForCase(session.score, session.maxScore);
  const objectives = objectiveResults(caseDef, session);
  const steps = pathReview(caseDef, session);

  return (
    <section className="case-ending" data-testid="case-ending">
      <span className="eyebrow">CASE COMPLETE</span>
      <h2>{node?.title ?? "病例总结"}</h2>
      {node?.body && <SafeMarkdown>{node.body}</SafeMarkdown>}
      {node?.data && node.data.length > 0 && (
        <div className="lab-grid case-data">
          {node.data.map((field) => (
            <div className="lab-item" key={field.label}>
              <span>{field.label}</span>
              <strong>{field.value}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="case-result" data-testid="case-result">
        <div className="score-dial">
          <strong data-testid="case-score">
            {session.score}
            <small> / {session.maxScore}</small>
          </strong>
          <span>{Math.round(Math.max(0, ratio) * 100)}%</span>
        </div>
        <div className="result-copy">
          <span className="eyebrow">SCORE</span>
          <p>
            {ratio >= 0.8
              ? "本次决策较完整，建议按 Good 回忆评分复习。"
              : ratio >= 0.5
                ? "关键步骤有遗漏，建议按 Hard 复习并重看解析。"
                : "本次得分较低，建议按 Again 复习并重看路径。"}
          </p>
          <p className="result-disclaimer">{caseDef.disclaimer}</p>
        </div>
      </div>

      <h3 className="result-section-title">学习目标</h3>
      <ul className="objective-results">
        {objectives.map((objective) => (
          <li
            key={objective.id}
            className={objective.achieved ? "is-achieved" : "is-missed"}
          >
            <span className="objective-icon">
              {objective.achieved ? <IconCheck size={15} /> : <IconX size={15} />}
            </span>
            <span>{objective.title}</span>
            <em>
              {objective.achieved ? "达成" : "未达成"} · {objective.earned >= 0 ? "+" : ""}
              {objective.earned}
            </em>
          </li>
        ))}
      </ul>

      <details className="path-review" data-testid="case-path">
        <summary>回顾这次路径（{steps.length} 步）</summary>
        <ol>
          {steps.map((step, index) => (
            <li key={`${step.nodeId}-${index}`}>
              <span className="path-index">{index + 1}</span>
              <div>
                <strong>{step.title}</strong>
                {step.choiceLabel && (
                  <p>
                    选择：{step.choiceLabel}
                    {typeof step.score === "number" && (
                      <em>
                        （{step.score >= 0 ? "+" : ""}
                        {step.score}）
                      </em>
                    )}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </details>

      {caseDef.references.length > 0 && (
        <details className="sources">
          <summary>参考来源</summary>
          <ul>
            {caseDef.references.map((reference) => (
              <li key={reference}>{reference}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="rating-panel case-rating" data-testid="case-rating">
        <div className="rating-head">
          <span className="eyebrow">SELF RATING</span>
          <p>
            建议评分：{RATING_LABELS[suggested]}。病例得分会影响建议，但最终以你对自己回忆/决策的感觉为准。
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
              onClick={() => onRate(rating)}
              disabled={busy}
              data-testid={`case-rate-${rating}`}
            >
              <span>{RATING_LABELS[rating]}</span>
              <small>{rating === suggested ? "建议" : "自评"}</small>
            </button>
          ))}
        </div>
        <p className="rating-foot">
          完成后写入 FSRS 复习计划；中途退出不会更新复习进度。
        </p>
      </div>
      <p className="case-education-note">
        仅供医学教育，不用于诊断、治疗或患者个体化决策；不能替代临床带教与指南。
      </p>
    </section>
  );
}
