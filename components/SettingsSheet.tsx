"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  APP_NAME,
  APP_VERSION,
  KIND_LABELS,
  MEDICAL_DISCLAIMER,
  REVIEW_KINDS,
  type ReviewKind,
  type Settings,
} from "@/lib/schema";
import {
  IconDownload,
  IconInfo,
  IconRefresh,
  IconShield,
  IconTrash,
  IconUpload,
} from "./icons";
import { Sheet } from "./Sheet";

export interface SettingsSheetProps {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  onChangeDefaultTab: (tab: ReviewKind) => void;
  onClose: () => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (
    file: File,
    mode: "merge" | "replace",
  ) => Promise<void>;
  onImportCasePack: (file: File) => Promise<void>;
  onDownloadCasePackTemplate: () => void;
  onRestoreStarter: () => Promise<void>;
  onClearAll: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
}

export function SettingsSheet({
  settings,
  updateSettings,
  onChangeDefaultTab,
  onClose,
  onExportBackup,
  onImportBackup,
  onImportCasePack,
  onDownloadCasePackTemplate,
  onRestoreStarter,
  onClearAll,
}: SettingsSheetProps) {
  const backupInputRef = useRef<HTMLInputElement>(null);
  const packInputRef = useRef<HTMLInputElement>(null);
  const backupModeRef = useRef<"merge" | "replace">("merge");
  const [busy, setBusy] = useState<string | null>(null);
  const [storage, setStorage] = useState<{
    usage: number;
    quota: number;
  } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  const refreshStorage = useCallback(async () => {
    try {
      if (navigator.storage?.estimate) {
        const estimate = await navigator.storage.estimate();
        setStorage({
          usage: estimate.usage ?? 0,
          quota: estimate.quota ?? 0,
        });
      }
      if (navigator.storage?.persisted) {
        setPersisted(await navigator.storage.persisted());
      }
    } catch {
      setStorage(null);
    }
  }, []);

  useEffect(() => {
    void refreshStorage();
  }, [refreshStorage]);

  const updateDailyNew = (kind: ReviewKind, raw: string) => {
    const value = Number.parseInt(raw, 10);
    if (!Number.isFinite(value)) return;
    updateSettings({
      dailyNew: {
        ...settings.dailyNew,
        [kind]: Math.max(0, Math.min(50, value)),
      },
    });
  };

  const pickBackup = (mode: "merge" | "replace") => {
    backupModeRef.current = mode;
    backupInputRef.current?.click();
  };

  const handleBackupFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy("backup");
    try {
      await onImportBackup(file, backupModeRef.current);
    } finally {
      setBusy(null);
    }
  };

  const handlePackFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy("pack");
    try {
      await onImportCasePack(file);
    } finally {
      setBusy(null);
    }
  };

  const handleExport = async () => {
    setBusy("export");
    try {
      await onExportBackup();
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async () => {
    setBusy("restore");
    try {
      await onRestoreStarter();
    } finally {
      setBusy(null);
    }
  };

  const requestPersistent = async () => {
    try {
      if (navigator.storage?.persist) {
        const granted = await navigator.storage.persist();
        setPersisted(granted);
      }
      await refreshStorage();
    } catch {
      setPersisted(false);
    }
  };

  const usagePercent =
    storage && storage.quota > 0
      ? Math.min(100, (storage.usage / storage.quota) * 100)
      : 0;

  return (
    <Sheet
      title="设置"
      eyebrow="LOCAL FIRST"
      onClose={onClose}
      testId="settings-sheet"
    >
      <section className="settings-section">
        <h3>学习</h3>
        <div className="settings-row settings-row-block">
          <div>
            <strong>每日新卡上限</strong>
            <p>按本地日期统计已经新学过的数量；到达上限后当天只复习已学内容。</p>
          </div>
          <div className="daily-limit-grid">
            {REVIEW_KINDS.map((kind) => (
              <label key={kind} className="daily-limit">
                <span>{KIND_LABELS[kind]}</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={1}
                  value={settings.dailyNew[kind]}
                  onChange={(event) =>
                    updateDailyNew(kind, event.target.value)
                  }
                  data-testid={`setting-limit-${kind}`}
                />
              </label>
            ))}
          </div>
        </div>

        <label className="settings-row">
          <div>
            <strong>默认进入</strong>
            <p>首次打开或没有上次记录时进入的模块。</p>
          </div>
          <select
            value={settings.defaultTab}
            onChange={(event) =>
              onChangeDefaultTab(event.target.value as ReviewKind)
            }
            data-testid="setting-default-tab"
          >
            {REVIEW_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </label>

        <label className="settings-row">
          <div>
            <strong>评分按钮显示间隔预览</strong>
            <p>关闭后仍按 FSRS 正常排期，只是不显示“多少天”。</p>
          </div>
          <input
            type="checkbox"
            checked={settings.showIntervals}
            onChange={(event) =>
              updateSettings({ showIntervals: event.target.checked })
            }
            data-testid="setting-show-intervals"
          />
        </label>

        <details className="settings-advanced">
          <summary>高级：FSRS 与图片压缩</summary>
          <label className="settings-row">
            <div>
              <strong>目标保留率</strong>
              <p>默认 0.9。调高会更频繁地安排复习；仅影响之后的新排期。</p>
            </div>
            <select
              value={settings.fsrsRetention}
              onChange={(event) =>
                updateSettings({
                  fsrsRetention: Number(event.target.value),
                })
              }
            >
              <option value={0.85}>0.85</option>
              <option value={0.9}>0.9</option>
              <option value={0.95}>0.95</option>
            </select>
          </label>
          <label className="settings-row">
            <div>
              <strong>图片最长边</strong>
              <p>仅影响之后导入的图片；已有图片不会被重新压缩。</p>
            </div>
            <select
              value={settings.imageMaxEdge}
              onChange={(event) =>
                updateSettings({ imageMaxEdge: Number(event.target.value) })
              }
            >
              {[1024, 1536, 2048, 3072, 4096].map((edge) => (
                <option key={edge} value={edge}>
                  {edge} px
                </option>
              ))}
            </select>
          </label>
          <label className="settings-row">
            <div>
              <strong>图片压缩质量</strong>
              <p>会重新编码并去掉 EXIF；降低质量可节省空间。</p>
            </div>
            <span className="quality-control">
              <input
                type="range"
                min={0.5}
                max={0.95}
                step={0.05}
                value={settings.imageQuality}
                onChange={(event) =>
                  updateSettings({
                    imageQuality: Number(event.target.value),
                  })
                }
              />
              <em>{Math.round(settings.imageQuality * 100)}%</em>
            </span>
          </label>
        </details>
      </section>

      <section className="settings-section">
        <h3>数据</h3>
        <p className="settings-note">
          备份 ZIP 可能包含你的图片和学习记录，请妥善保管；导入前请确认文件来源。
        </p>
        <div className="settings-actions">
          <button
            type="button"
            className="btn-primary btn-small"
            onClick={() => void handleExport()}
            disabled={busy !== null}
            data-testid="export-backup"
          >
            <IconDownload size={16} />
            {busy === "export" ? "正在打包…" : "导出备份（ZIP）"}
          </button>
          <button
            type="button"
            className="btn-secondary btn-small"
            onClick={() => pickBackup("merge")}
            disabled={busy !== null}
            data-testid="import-backup-merge"
          >
            <IconUpload size={16} />
            导入备份（合并）
          </button>
          <button
            type="button"
            className="btn-secondary btn-small"
            onClick={() => pickBackup("replace")}
            disabled={busy !== null}
            data-testid="import-backup-replace"
          >
            <IconUpload size={16} />
            导入备份（替换全部）
          </button>
          <button
            type="button"
            className="btn-secondary btn-small"
            onClick={() => packInputRef.current?.click()}
            disabled={busy !== null}
            data-testid="settings-import-case-pack"
          >
            <IconUpload size={16} />
            导入病例包
          </button>
          <button
            type="button"
            className="btn-text btn-small"
            onClick={onDownloadCasePackTemplate}
          >
            下载病例包模板
          </button>
        </div>

        <div className="storage-box">
          <div className="storage-head">
            <strong>存储占用</strong>
            <button
              type="button"
              className="icon-button"
              onClick={() => void refreshStorage()}
              aria-label="刷新存储占用"
              title="刷新"
            >
              <IconRefresh size={16} />
            </button>
          </div>
          {storage ? (
            <>
              <div className="meter" aria-hidden="true">
                <i style={{ width: `${usagePercent}%` }} />
              </div>
              <p>
                已使用 {formatBytes(storage.usage)} / 可用约{" "}
                {formatBytes(storage.quota)}（{usagePercent.toFixed(1)}%）
              </p>
            </>
          ) : (
            <p>当前浏览器不支持读取存储估算。</p>
          )}
          <p>
            持久化存储：
            {persisted === null
              ? "未知"
              : persisted
                ? "已开启"
                : "未开启（浏览器可能在空间不足时清理数据）"}
          </p>
          {persisted !== true && (
            <button
              type="button"
              className="btn-secondary btn-small"
              onClick={() => void requestPersistent()}
            >
              <IconShield size={16} />
              请求持久化存储
            </button>
          )}
        </div>

        <div className="settings-actions">
          <button
            type="button"
            className="btn-secondary btn-small"
            onClick={() => void handleRestore()}
            disabled={busy !== null}
            data-testid="restore-starter"
          >
            <IconRefresh size={16} />
            {busy === "restore" ? "正在恢复…" : "恢复示例内容"}
          </button>
          <button
            type="button"
            className="btn-danger btn-small"
            onClick={onClearAll}
            disabled={busy !== null}
            data-testid="clear-all"
          >
            <IconTrash size={16} />
            清空数据
          </button>
        </div>
        <p className="settings-note">
          “清空数据”会删除本地图片、卡片、病例、复习记录和设置；内置判读模板会保留，示例内容可在之后恢复。
        </p>

        <input
          ref={backupInputRef}
          type="file"
          accept=".zip,application/zip"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void handleBackupFile(file);
          }}
        />
        <input
          ref={packInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void handlePackFile(file);
          }}
        />
      </section>

      <section className="settings-section">
        <h3>内容与安全</h3>
        <div className="settings-callout">
          <IconInfo size={18} />
          <div>
            <strong>仅供医学教育</strong>
            <p>{MEDICAL_DISCLAIMER}</p>
          </div>
        </div>
        <p className="settings-note">
          示例图片、示例病例和 ABG 模板尚未由临床老师签字；界面会标记为“示例/待审核”。请核对公式、参考范围与病例内容后再用于复习。
        </p>
        <p className="settings-note">
          你自建的图片卡标签由你自己填写，准确性由你负责。不要放入可识别患者信息；临床图片请先脱敏。图片与记录只保存在本机，不执行远程 OCR、不调用 AI。
        </p>
        <details className="settings-advanced">
          <summary>审核、许可与参考</summary>
          <ul className="settings-list">
            <li>示例示意图为 MedTok 原创，采用 CC BY 4.0 许可；每张图的来源与许可显示在卡片上。</li>
            <li>ABG 公式采用教材常用公式；参考范围因实验室而异，正式使用前需由临床老师审核。</li>
            <li>病例为虚构教学病例，不来自真实患者；病例包的审核人仅为文件声明，应用未验证其身份或医学内容。</li>
            <li>图片限制：PNG/JPEG/WebP，≤10 MB，不允许 SVG；导入时重新编码以去除 EXIF/GPS。</li>
            <li>本应用没有账号、遥测、分析 SDK 或云端同步。</li>
          </ul>
        </details>
        <div className="settings-callout is-muted">
          <IconInfo size={18} />
          <div>
            <strong>运行时 AI：未启用</strong>
            <p>
              MVP 不调用任何模型、不保存 API key、不发送图片或患者数据。后续若要加入 AI 解释，必须默认关闭并采用 BYOK。
            </p>
          </div>
        </div>
      </section>

      <section className="settings-section settings-about">
        <h3>关于</h3>
        <div className="about-grid">
          <span>版本</span>
          <strong>
            {APP_NAME} v{APP_VERSION}
          </strong>
          <span>形态</span>
          <span>Next.js 静态导出 + PWA + 可选 Capacitor Android</span>
          <span>数据</span>
          <span>IndexedDB（Dexie），完全本地</span>
          <span>许可</span>
          <span>
            MIT License（界面与工程参考 GitTok，保留其 MIT 许可）
          </span>
        </div>
        <p className="settings-note">
          这是学习工具，不是医疗器械，也不是诊断、治疗或处方建议。遇到内容错误，可以在卡片/病例上标记问题，或导出备份反馈给作者。
        </p>
      </section>
    </Sheet>
  );
}
