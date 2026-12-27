"use client";

import { useMemo } from "react";
import { computeStats } from "@/lib/stats";
import {
  KIND_LABELS,
  formatPercent,
  type CaseDef,
  type DrillTemplate,
  type ImageCard,
  type Review,
  type ReviewItem,
  type Settings,
} from "@/lib/schema";
import { Sheet } from "./Sheet";

export interface StatsSheetProps {
  reviewItems: ReviewItem[];
  reviews: Review[];
  imageCards: ImageCard[];
  drillTemplates: DrillTemplate[];
  cases: CaseDef[];
  settings: Settings;
  now: number;
  onClose: () => void;
}

export function StatsSheet({
  reviewItems,
  reviews,
  imageCards,
  drillTemplates,
  cases,
  settings,
  now,
  onClose,
}: StatsSheetProps) {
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
  const maxForecast = Math.max(1, ...stats.forecast.map((day) => day.count));
  const contentCount = {
    image: imageCards.length,
    drill: drillTemplates.filter((template) => template.enabled).length,
    case: cases.length,
  } as const;

  return (
    <Sheet title="统计" eyebrow="INSIGHTS · LOCAL ONLY" onClose={onClose} testId="stats-sheet">
      <div className="stats-summary">
        <div className="stat-card">
          <span>连续天数</span>
          <strong data-testid="stats-streak">{stats.today.streak}</strong>
          <small>本地日期有复习记录</small>
        </div>
        <div className="stat-card">
          <span>今日已复习</span>
          <strong data-testid="stats-reviewed">{stats.today.reviewed}</strong>
          <small>新学 {stats.today.newIntroduced} 次</small>
        </div>
        <div className="stat-card">
          <span>今日待学</span>
          <strong data-testid="stats-planned">{stats.today.planned}</strong>
          <small>
            到期 {stats.today.due} · 新卡 {stats.today.newAvailable}
          </small>
        </div>
        <div className="stat-card">
          <span>自评记得率</span>
          <strong>{formatPercent(stats.today.recallRate)}</strong>
          <small>记得 + 轻松 / 全部复习</small>
        </div>
      </div>

      <section className="stats-section">
        <div className="stats-section-head">
          <h3>按模块</h3>
          <span>今日计划与历史自评</span>
        </div>
        <div className="module-stats">
          {stats.byKind.map((stat) => (
            <div className={`module-stat module-${stat.kind}`} key={stat.kind}>
              <div className="module-stat-head">
                <span>{KIND_LABELS[stat.kind]}</span>
                <strong>{stat.planned}</strong>
                <small>今日待学</small>
              </div>
              <div className="module-stat-grid">
                <span>内容 {contentCount[stat.kind]}</span>
                <span>到期 {stat.due}</span>
                <span>新卡 {stat.newAvailable}</span>
                <span>今日已复习 {stat.reviewedToday}</span>
              </div>
              <div className="metric-row">
                <span>记得率</span>
                <div className="meter" aria-hidden="true">
                  <i style={{ width: `${Math.round((stat.recallRate ?? 0) * 100)}%` }} />
                </div>
                <em>{formatPercent(stat.recallRate)}</em>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="stats-section">
        <div className="stats-section-head">
          <h3>准确率与得分</h3>
          <span>来自本地复习记录</span>
        </div>
        <div className="metric-cards">
          <div className="metric-card">
            <span>判读正确率</span>
            <strong>{formatPercent(stats.today.drillAccuracy)}</strong>
            <small>判读首答（每次生成新题）</small>
          </div>
          <div className="metric-card">
            <span>图片记得率</span>
            <strong>{formatPercent(stats.today.imageRecallRate)}</strong>
            <small>图片卡自评 Good/Easy</small>
          </div>
          <div className="metric-card">
            <span>病例平均分</span>
            <strong>{formatPercent(stats.today.caseAverage)}</strong>
            <small>已完成病例得分比例</small>
          </div>
        </div>
      </section>

      <section className="stats-section">
        <div className="stats-section-head">
          <h3>未来 7 天到期</h3>
          <span>按当前复习项 due 估算</span>
        </div>
        <div className="forecast" data-testid="stats-forecast">
          {stats.forecast.map((day) => (
            <div className="forecast-day" key={day.dayKey}>
              <div className="forecast-bar-wrap">
                <div
                  className={`forecast-bar${
                    day.count > 0 ? " is-active" : ""
                  }`}
                  style={{
                    height: `${Math.max(4, (day.count / maxForecast) * 100)}%`,
                  }}
                  title={`${day.dayKey}：${day.count} 项到期`}
                  aria-label={`${day.label} ${day.count} 项到期`}
                />
              </div>
              <strong>{day.count}</strong>
              <span>{day.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="stats-section">
        <div className="stats-section-head">
          <h3>易错标签</h3>
          <span>按自评偏低/答错/病例低分统计</span>
        </div>
        {stats.tagWeakness.length === 0 ? (
          <p className="empty-hint">完成更多复习后，会在这里显示薄弱的标签。</p>
        ) : (
          <ul className="weak-list" data-testid="stats-weak-tags">
            {stats.tagWeakness.map((tag) => (
              <li key={tag.label}>
                <span className="weak-label">{tag.label}</span>
                <div className="meter" aria-hidden="true">
                  <i style={{ width: `${Math.round(tag.weakRate * 100)}%` }} />
                </div>
                <em>
                  {tag.weak}/{tag.reviews}
                </em>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="stats-section">
        <div className="stats-section-head">
          <h3>病例专科表现</h3>
          <span>平均得分比例</span>
        </div>
        {stats.specialtyWeakness.length === 0 ? (
          <p className="empty-hint">完成病例后，会按专科显示平均分。</p>
        ) : (
          <ul className="weak-list">
            {stats.specialtyWeakness.map((item) => (
              <li key={item.specialty}>
                <span className="weak-label">{item.specialty}</span>
                <div className="meter" aria-hidden="true">
                  <i style={{ width: `${Math.round((item.averageScore ?? 0) * 100)}%` }} />
                </div>
                <em>{formatPercent(item.averageScore)}</em>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="stats-foot">
        所有统计只在当前设备计算，没有埋点。到期预测按当前复习项估算；复习数量不代表掌握程度，
        请结合间隔与正确率判断。已暂停 {stats.totals.suspended} 项，已标记 {stats.totals.flagged} 项。
      </p>
    </Sheet>
  );
}
