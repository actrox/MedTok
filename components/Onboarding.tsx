"use client";

import { MEDICAL_DISCLAIMER } from "@/lib/schema";
import { useModalLayer } from "@/lib/useModalLayer";
import { IconCase, IconDrill, IconImagePlus, IconShield, LogoMark } from "./icons";

export function Onboarding({ onStart }: { onStart: () => void }) {
  useModalLayer("onboarding", onStart);
  return (
    <div
      className="overlay onboarding"
      role="dialog"
      aria-modal="true"
      aria-label="欢迎使用 MedTok"
      data-testid="onboarding"
    >
      <div className="onboarding-inner">
        <div className="onboarding-brand">
          <LogoMark size={42} />
          <span>MedTok</span>
          <em>LOCAL</em>
        </div>
        <span className="eyebrow">MEDICAL RECALL, LOCAL FIRST</span>
        <h1>
          把医学学习，
          <br />
          <span>刷成条件反射。</span>
        </h1>
        <p className="onboarding-lead">
          一屏一个单元。刷图遮挡、ABG 判读、临床病例，都用同一套 FSRS
          安排复习；不需要账号，数据只在本机。
        </p>
        <ul className="onboarding-modules">
          <li>
            <span className="onboarding-icon is-mask">
              <IconImagePlus size={22} />
            </span>
            <div>
              <strong>刷图 · MedMask</strong>
              <p>用自己的解剖/病理/影像图片做遮挡卡，先回忆再揭示。</p>
            </div>
          </li>
          <li>
            <span className="onboarding-icon is-drill">
              <IconDrill size={22} />
            </span>
            <div>
              <strong>判读 · MedDrill</strong>
              <p>ABG 数值由算法生成，四个选项，逐步解析酸碱失衡。</p>
            </div>
          </li>
          <li>
            <span className="onboarding-icon is-case">
              <IconCase size={22} />
            </span>
            <div>
              <strong>病例 · CaseTok</strong>
              <p>5–10 分钟一个虚构病例，逐步做决策，拿到评分与依据。</p>
            </div>
          </li>
        </ul>
        <div className="onboarding-safety">
          <IconShield size={18} />
          <div>
            <strong>仅供医学教育，不是医疗器械</strong>
            <p>{MEDICAL_DISCLAIMER}</p>
          </div>
        </div>
        <p className="onboarding-privacy">
          无账号 · 无遥测 · 无云端同步 · 无运行时 AI · 不发送图片或患者数据
        </p>
        <button
          type="button"
          className="btn-primary onboarding-start"
          onClick={onStart}
          data-testid="onboarding-start"
          autoFocus
        >
          开始使用
        </button>
        <p className="onboarding-foot">
          判读模板与示例病例尚未完成临床老师签字，界面会明确标记为示例/待审核。
        </p>
      </div>
    </div>
  );
}
