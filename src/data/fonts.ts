/**
 * Font list for the font picker: only fonts that are actually installed.
 *
 * 1. Chromium's Local Font Access API (`queryLocalFonts`) lists every
 *    installed family. It may need a user gesture, so we retry it when the
 *    user opens the font picker.
 * 2. Fallback: probe a curated list of common Windows/macOS/Linux fonts by
 *    measuring text — a missing font renders in the fallback face.
 */

/** Popular, widely available fonts shown at the top of the list when present. */
export const POPULAR_FONTS = [
  'Arial', 'Calibri', 'Cambria', 'Georgia', 'Garamond', 'Helvetica', 'Times New Roman', 'Verdana',
  'Segoe UI', 'Tahoma', 'Trebuchet MS', 'Courier New', 'Consolas', 'Comic Sans MS', 'Impact',
  'Palatino Linotype', 'Book Antiqua', 'Century Gothic', 'Franklin Gothic Medium', 'Lucida Sans Unicode',
  'Baskerville', 'Didot', 'Futura', 'Gill Sans', 'Optima', 'Palatino', 'Avenir', 'Menlo', 'Monaco',
  'American Typewriter', 'Andale Mono', 'Apple Chancery', 'Bradley Hand', 'Brush Script MT', 'Marker Felt',
  'Papyrus', 'Zapfino', 'Herculanum', 'Jazz LET',
  'DejaVu Sans', 'DejaVu Serif', 'Liberation Sans', 'Liberation Serif', 'Liberation Mono', 'Ubuntu',
  'Noto Sans', 'Noto Serif', 'Carlito', 'Caladea', 'Roboto', 'Open Sans', 'Lato', 'Source Sans Pro',
];

/** The editor and all exports default to Calibri (Carlito/Arial if missing). */
export const DEFAULT_FONT_LABEL = 'Calibri';

let ctx: CanvasRenderingContext2D | null = null;

/** True when `family` renders differently from all generic fallbacks. */
export const isFontInstalled = (family: string): boolean => {
  if (typeof document === 'undefined') return false;
  if (!ctx) ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return true;
  const sample = 'mmmmmmmmmmlli1WQ@#&';
  return ['monospace', 'serif', 'sans-serif'].some(base => {
    ctx!.font = `72px ${base}`;
    const baseWidth = ctx!.measureText(sample).width;
    ctx!.font = `72px "${family}", ${base}`;
    return ctx!.measureText(sample).width !== baseWidth;
  });
};

let cached: string[] | null = null;
let fromSystem = false;

const detectCurated = (): string[] => POPULAR_FONTS.filter(isFontInstalled);

/** Every installed family, sorted. Popular-but-missing fonts are excluded. */
export const loadFonts = async (): Promise<{ all: string[]; popular: string[] }> => {
  if (!cached || !fromSystem) {
    try {
      if (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function') {
        const fonts = await window.queryLocalFonts();
        const families = Array.from(new Set(fonts.map(f => f.family).filter(Boolean)));
        if (families.length > 0) {
          cached = families.sort((a, b) => a.localeCompare(b));
          fromSystem = true;
        }
      }
    } catch {
      // Permission/gesture not available yet; fall back below and retry later.
    }
    if (!cached) cached = detectCurated().sort((a, b) => a.localeCompare(b));
  }
  const set = new Set(cached.map(f => f.toLowerCase()));
  const popular = POPULAR_FONTS.filter(f => set.has(f.toLowerCase())).slice(0, 14);
  return { all: cached, popular };
};

export const fontsFromSystem = (): boolean => fromSystem;
