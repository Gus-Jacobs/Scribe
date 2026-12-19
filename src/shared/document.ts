import type { CustomElement } from '../CustomTypes';

/**
 * Document-level settings and the .scribe file format. Shared by the main
 * process (save/open/export) and the renderer (editor, page view).
 */

export type PageSizeName = 'letter' | 'a4' | 'legal';
export type Orientation = 'portrait' | 'landscape';
export type HFAlign = 'left' | 'center' | 'right';

/** Paper sizes in inches (portrait). */
export const PAGE_SIZES: Record<PageSizeName, { width: number; height: number; label: string }> = {
  letter: { width: 8.5, height: 11, label: 'US Letter (8.5 × 11 in)' },
  a4: { width: 8.27, height: 11.69, label: 'A4 (210 × 297 mm)' },
  legal: { width: 8.5, height: 14, label: 'US Legal (8.5 × 14 in)' },
};

export interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PageSetup {
  size: PageSizeName;
  orientation: Orientation;
  /** Inches. */
  margins: Margins;
}

export interface HeaderFooter {
  /** Free text; `{page}` and `{pages}` become live page numbers. */
  headerText: string;
  headerAlign: HFAlign;
  footerText: string;
  footerAlign: HFAlign;
  /** Hide the header and footer on page 1 (title pages). */
  differentFirstPage: boolean;
}

export interface DocSettings {
  page: PageSetup;
  headerFooter: HeaderFooter;
}

export const DEFAULT_MARGINS: Margins = { top: 1, right: 1, bottom: 1, left: 1 };

export const MARGIN_PRESETS: { name: string; margins: Margins }[] = [
  { name: 'Normal', margins: { top: 1, right: 1, bottom: 1, left: 1 } },
  { name: 'Narrow', margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } },
  { name: 'Moderate', margins: { top: 1, right: 0.75, bottom: 1, left: 0.75 } },
  { name: 'Wide', margins: { top: 1, right: 2, bottom: 1, left: 2 } },
];

export const DEFAULT_DOC_SETTINGS: DocSettings = {
  page: { size: 'letter', orientation: 'portrait', margins: { ...DEFAULT_MARGINS } },
  headerFooter: {
    headerText: '',
    headerAlign: 'right',
    footerText: '',
    footerAlign: 'center',
    differentFirstPage: false,
  },
};

/** One indent step (Indent button / Tab) in inches — Word's default. */
export const INDENT_STEP_IN = 0.5;
/** CSS pixels per inch. */
export const PX_PER_IN = 96;

export const cloneSettings = (s: DocSettings): DocSettings => JSON.parse(JSON.stringify(s));

const num = (value: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

/** Coerce anything (old files, hand-edited JSON) into valid settings. */
export const normalizeSettings = (raw: unknown): DocSettings => {
  const d = DEFAULT_DOC_SETTINGS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<DocSettings>;
  const page = (r.page ?? {}) as Partial<PageSetup>;
  const m = (page.margins ?? {}) as Partial<Margins>;
  const hf = (r.headerFooter ?? {}) as Partial<HeaderFooter>;
  return {
    page: {
      size: oneOf(page.size, ['letter', 'a4', 'legal'] as const, d.page.size),
      orientation: oneOf(page.orientation, ['portrait', 'landscape'] as const, d.page.orientation),
      margins: {
        top: num(m.top, 1, 0, 4),
        right: num(m.right, 1, 0, 4),
        bottom: num(m.bottom, 1, 0, 4),
        left: num(m.left, 1, 0, 4),
      },
    },
    headerFooter: {
      headerText: typeof hf.headerText === 'string' ? hf.headerText : '',
      headerAlign: oneOf(hf.headerAlign, ['left', 'center', 'right'] as const, d.headerFooter.headerAlign),
      footerText: typeof hf.footerText === 'string' ? hf.footerText : '',
      footerAlign: oneOf(hf.footerAlign, ['left', 'center', 'right'] as const, d.headerFooter.footerAlign),
      differentFirstPage: !!hf.differentFirstPage,
    },
  };
};

/** Page dimensions in inches, honoring orientation. */
export const pageDimensions = (page: PageSetup): { width: number; height: number } => {
  const size = PAGE_SIZES[page.size] ?? PAGE_SIZES.letter;
  return page.orientation === 'landscape'
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height };
};

/** Replace `{page}` / `{pages}` tokens with numbers (editor display). */
export const expandHeaderFooter = (text: string, page: number, pages: number): string =>
  text.replace(/\{page\}/gi, String(page)).replace(/\{pages\}/gi, String(pages));

/** Split header/footer text into literal and token parts (for exporters). */
export const tokenizeHeaderFooter = (
  text: string
): ({ kind: 'text'; value: string } | { kind: 'page' } | { kind: 'pages' })[] => {
  const parts: ({ kind: 'text'; value: string } | { kind: 'page' } | { kind: 'pages' })[] = [];
  const re = /\{(page|pages)\}/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) parts.push({ kind: 'text', value: text.slice(last, match.index) });
    parts.push({ kind: match[1].toLowerCase() === 'pages' ? 'pages' : 'page' });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', value: text.slice(last) });
  return parts;
};

export const hasHeaderFooter = (hf: HeaderFooter): boolean =>
  hf.headerText.trim() !== '' || hf.footerText.trim() !== '';

// --- .scribe file format ---------------------------------------------------

/**
 * Version 2 wraps the content with document settings. Version 1 (Scribe
 * 1.0) was a bare JSON array of nodes and is still read transparently.
 */
export interface ScribeFile {
  format: 'scribe';
  version: 2;
  settings: DocSettings;
  content: CustomElement[];
}

export const serializeScribeFile = (content: CustomElement[], settings: DocSettings): string =>
  JSON.stringify({ format: 'scribe', version: 2, settings, content } satisfies ScribeFile, null, 2);

export const parseScribeFile = (json: string): { content: CustomElement[]; settings: DocSettings } => {
  const data = JSON.parse(json) as unknown;
  if (Array.isArray(data)) {
    return { content: data as CustomElement[], settings: normalizeSettings(null) };
  }
  if (data && typeof data === 'object' && Array.isArray((data as ScribeFile).content)) {
    const file = data as ScribeFile;
    return { content: file.content, settings: normalizeSettings(file.settings) };
  }
  throw new Error('This file is not a valid Scribe document.');
};
