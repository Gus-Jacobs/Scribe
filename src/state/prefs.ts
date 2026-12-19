import { useCallback, useEffect, useState } from 'react';
import { CustomTheme, DEFAULT_CUSTOM_THEME } from '../data/themes';

/**
 * App-wide preferences (not part of any document), persisted in
 * localStorage. `theme` and `customTheme` keep their Scribe 1.0 keys so
 * existing users keep their look.
 */

export interface AutocorrectPrefs {
  smartQuotes: boolean;
  dashes: boolean;
  capitalize: boolean;
  symbols: boolean;
}

export interface Prefs {
  /** A theme name from data/themes, or 'auto' to follow the OS. */
  theme: string;
  customTheme: CustomTheme;
  autocorrect: AutocorrectPrefs;
  markdownShortcuts: boolean;
  zoom: number;
  pageView: boolean;
  showOutline: boolean;
  /** Pop up tips for features the user hasn't seen yet. */
  showTips: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'light',
  customTheme: DEFAULT_CUSTOM_THEME,
  autocorrect: { smartQuotes: true, dashes: true, capitalize: true, symbols: true },
  markdownShortcuts: true,
  zoom: 1,
  pageView: true,
  showOutline: false,
  showTips: true,
};

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
export const clampZoom = (z: number): number => Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) * 100) / 100;

const PREFS_KEY = 'scribe.prefs';

const read = <T,>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

export const loadPrefs = (): Prefs => {
  const stored = read<Partial<Prefs>>(PREFS_KEY) ?? {};
  let theme = DEFAULT_PREFS.theme;
  try {
    theme = localStorage.getItem('theme') || theme;
  } catch {
    /* storage unavailable */
  }
  return {
    ...DEFAULT_PREFS,
    ...stored,
    theme,
    customTheme: { ...DEFAULT_CUSTOM_THEME, ...(read<CustomTheme>('customTheme') ?? {}) },
    autocorrect: { ...DEFAULT_PREFS.autocorrect, ...(stored.autocorrect ?? {}) },
    zoom: clampZoom(typeof stored.zoom === 'number' ? stored.zoom : 1),
  };
};

const savePrefs = (prefs: Prefs): void => {
  try {
    const { theme, customTheme, ...rest } = prefs;
    localStorage.setItem('theme', theme);
    localStorage.setItem('customTheme', JSON.stringify(customTheme));
    localStorage.setItem(PREFS_KEY, JSON.stringify(rest));
  } catch {
    /* storage unavailable */
  }
};

/** Preferences shared across all open windows (storage events sync them). */
export const usePrefs = (): [Prefs, (patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)) => void] => {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PREFS_KEY || e.key === 'theme' || e.key === 'customTheme') setPrefs(loadPrefs());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = useCallback((patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)) => {
    setPrefs(prev => {
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
      next.zoom = clampZoom(next.zoom);
      savePrefs(next);
      return next;
    });
  }, []);

  return [prefs, update];
};

/** Resolve 'auto' to light/dark from the OS setting, live. */
export const useResolvedTheme = (theme: string): string => {
  const query = '(prefers-color-scheme: dark)';
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return theme === 'auto' ? (systemDark ? 'dark' : 'light') : theme;
};
