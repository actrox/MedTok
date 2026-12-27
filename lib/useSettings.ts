"use client";

import { useCallback, useEffect, useState } from "react";
import { db } from "./db";
import { normalizeSettings, readSettings, saveSettings } from "./settings";
import { DEFAULT_SETTINGS, SETTINGS_KV_KEY, type Settings } from "./schema";

export interface SettingsState {
  settings: Settings;
  loaded: boolean;
  /** Patch top-level fields (dailyNew must be passed as a whole object). */
  updateSettings: (patch: Partial<Settings>) => void;
  /** Re-read settings after backup import / clear. */
  reloadSettings: () => Promise<void>;
}

export function useSettings(): SettingsState {
  const [settings, setSettingsState] = useState<Settings>({
    ...DEFAULT_SETTINGS,
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    readSettings()
      .then((stored) => {
        if (!cancelled) {
          setSettingsState(stored);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettingsState((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      void saveSettings(next).catch(() => {
        // Storage may be unavailable; keep the in-memory value for this session.
      });
      return next;
    });
  }, []);

  const reloadSettings = useCallback(async () => {
    try {
      const stored = await readSettings();
      setSettingsState(stored);
    } catch {
      // Keep the current settings if storage is unavailable.
    }
  }, []);

  return { settings, loaded, updateSettings, reloadSettings };
}

export { SETTINGS_KV_KEY };
