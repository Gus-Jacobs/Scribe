import {
  CustomElement,
  CustomText,
  HeadingOneElement,
  HeadingTwoElement,
  HeadingThreeElement,
  TableCellElement,
  TableElement,
} from '../CustomTypes';
import {
  DocSettings,
  HeaderFooter,
  INDENT_STEP_IN,
  PX_PER_IN,
  normalizeSettings,
  pageDimensions,
  tokenizeHeaderFooter,
} from '../shared/document';

/**
 * Slate -> HTML serializer (the export half of the HTML-Bridge Pipeline).
 * The output feeds html-to-docx, the .html exporter, PDF (printToPDF) and
 * Pandoc (.odt/.rtf), so everything must be expressed as inline styles on
 * plain HTML.
 */

type SlateNode = CustomElement | CustomText;
type HeadingElement = HeadingOneElement | HeadingTwoElement | HeadingThreeElement;

export interface SerializeOptions {
  /**
   * html-to-docx has gaps the DOCX path must work around:
   * - <hr> and paragraph borders are dropped → emit a glyph line instead
   *   (the importer converts it back).
   * - text-indent is unsupported → first-line and hanging indents are encoded
   *   as a tiny extra margin-left that docxWriter rewrites into real w:ind.
   * - tabs are collapsed → emitted as a sentinel character, rewritten to <w:tab/>.
   * - max-width on images breaks explicit width parsing → omit it.
   */
  docx?: boolean;
  /** Pandoc (.odt/.rtf) reads HTML whitespace like a browser and drops tabs. */
  pandoc?: boolean;
  /** Page size, margins, header and footer (adds @page CSS). */
  settings?: DocSettings;
}

const HR_GLYPH_LINE = '─'.repeat(36);

/** One indent step in CSS px (0.5in = 48px = 720 twips in Word). */
export const INDENT_STEP_PX = INDENT_STEP_IN * PX_PER_IN;
/** Extra px added to margin-left to mark a first-line indent (docx only). */
export const FIRST_LINE_MARKER_PX = 1;
/** Extra px added to margin-left to mark a hanging indent (docx only). */
export const HANGING_MARKER_PX = 2;
/** Stand-in for a tab character in the docx pipeline (Private Use Area). */
export const DOCX_TAB_SENTINEL = '\uE009';
/** Placeholders replaced with live PAGE / NUMPAGES fields in the docx header/footer. */
export const DOCX_PAGE_TOKEN = 'SCRIBEPAGEFIELD';
export const DOCX_PAGES_TOKEN = 'SCRIBEPAGESFIELD';

const HEADING_LEVELS: Record<string, number> = {
  'heading-one': 1,
  'heading-two': 2,
  'heading-three': 3,
};

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const isText = (node: SlateNode): node is CustomText => (node as CustomText).text !== undefined;

/**
 * White is the editor's dark-mode default text/highlight color. When a user
 * reverts colored text back to "white" the mark sticks around and then prints
 * as invisible (or grey) on the white page of every export target. Treat white
 * as "no explicit color" so reverting cleanly drops the style everywhere
 * (DOCX, PDF, HTML, Pandoc).
 */
const isDefaultWhite = (color: string): boolean => {
  const v = color.trim().toLowerCase().replace(/\s+/g, '');
  return (
    v === '#fff' ||
    v === '#ffffff' ||
    v === 'white' ||
    v === 'rgb(255,255,255)' ||
    v === 'rgba(255,255,255,1)'
  );
};

const cssSize = (value: string | number | undefined): string | undefined => {
  if (value === undefined || value === '' || value === 'auto') return undefined;
  return typeof value === 'number' ? `${value}px` : value;
};

/**
 * HTML collapses runs of spaces, which silently stripped users' manual
 * spacing from every export. Runs of 2+ spaces, and a space at the very start
 * of a block, become non-breaking spaces so they survive Word, PDF, HTML and
 * Pandoc alike. Tabs get a per-target encoding.
 */
const preserveWhitespace = (escaped: string, atBlockStart: boolean, opts: SerializeOptions): string => {
  let text = escaped.replace(/ {2,}/g, run => '\u00a0'.repeat(run.length));
  if (atBlockStart) text = text.replace(/^ /, '\u00a0');
  if (text.includes('\t')) {
    if (opts.docx) text = text.replace(/\t/g, DOCX_TAB_SENTINEL);
    else if (opts.pandoc) text = text.replace(/\t/g, '\u00a0'.repeat(4));
    else text = text.replace(/\t/g, '<span style="white-space: pre;">\t</span>');
  }
  return text;
};

const serializeText = (node: CustomText, opts: SerializeOptions, atBlockStart: boolean): string => {
  let text = preserveWhitespace(escapeHtml(node.text), atBlockStart, opts).replace(/\n/g, '<br />');

  if (node.bold) text = `<strong>${text}</strong>`;
  if (node.italic) text = `<em>${text}</em>`;
  if (node.underline) text = `<u>${text}</u>`;
  if (node.strikethrough) text = `<del>${text}</del>`;
  if (node.superscript) text = `<sup>${text}</sup>`;
  if (node.subscript) text = `<sub>${text}</sub>`;
  if (node.code) text = `<code style="font-family: 'Courier New', monospace;">${text}</code>`;

  let style = '';
  if (node.color && !isDefaultWhite(node.color)) style += `color: ${node.color};`;
  if (node.backgroundColor && !isDefaultWhite(node.backgroundColor)) {
    style += `background-color: ${node.backgroundColor};`;
  }
  // Sizes are stored as points; emit pt so Word/Pandoc keep the exact size
  // instead of treating it as px and shrinking it (72 → 54pt).
  if (node.fontSize) style += `font-size: ${node.fontSize}pt;`;
  if (node.fontFamily) style += `font-family: '${node.fontFamily}';`;

  return style ? `<span style="${escapeHtml(style)}">${text}</span>` : text;
};

const blockStyle = (node: CustomElement, opts: SerializeOptions): string => {
  const el = node as CustomElement & {
    align?: string;
    indent?: number;
    lineHeight?: number;
    hangingIndent?: boolean;
    firstLineIndent?: boolean;
  };
  let style = '';
  if (el.align) style += `text-align: ${el.align};`;
  const indentPx = Math.max(0, el.indent ?? 0) * INDENT_STEP_PX;
  if (opts.docx) {
    // Encoded as a margin marker; docxWriter turns it into a real w:ind.
    const marker = el.hangingIndent ? HANGING_MARKER_PX : el.firstLineIndent ? FIRST_LINE_MARKER_PX : 0;
    if (indentPx + marker > 0) style += `margin-left: ${indentPx + marker}px;`;
  } else if (el.hangingIndent) {
    style += `padding-left: ${indentPx + INDENT_STEP_PX}px; text-indent: -${INDENT_STEP_PX}px;`;
  } else {
    if (indentPx > 0) style += `margin-left: ${indentPx}px;`;
    if (el.firstLineIndent) style += `text-indent: ${INDENT_STEP_PX}px;`;
  }
  if (el.lineHeight) style += `line-height: ${el.lineHeight};`;
  return style ? ` style="${escapeHtml(style)}"` : '';
};

const collectHeadings = (nodes: SlateNode[], out: HeadingElement[] = []): HeadingElement[] => {
  for (const node of nodes) {
    if (isText(node)) continue;
    if (node.type in HEADING_LEVELS) out.push(node as HeadingElement);
    else if ('children' in node) collectHeadings(node.children as SlateNode[], out);
  }
  return out;
};

const plainText = (node: SlateNode): string => {
  if (isText(node)) return node.text;
  return (node.children as SlateNode[]).map(plainText).join('');
};

const serializeToc = (doc: SlateNode[]): string => {
  const headings = collectHeadings(doc).filter(h => plainText(h).trim() !== '');
  if (headings.length === 0) return '';
  const entries = headings
    .map(h => {
      const level = HEADING_LEVELS[h.type];
      const indent = (level - 1) * 24;
      return `<p style="margin: 2px 0 2px ${indent}px;">${escapeHtml(plainText(h))}</p>`;
    })
    .join('');
  return `<div><h2>Table of Contents</h2>${entries}</div>`;
};

const serializeCell = (cell: TableCellElement, serializeChildren: () => string): string => {
  const tag = cell.header ? 'th' : 'td';
  let style = 'border: 1px solid #999999; padding: 6px; vertical-align: top;';
  if (cell.backgroundColor) style += `background-color: ${cell.backgroundColor};`;
  if (cell.width) style += `width: ${cell.width}px;`;
  const span =
    (cell.colSpan && cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '') +
    (cell.rowSpan && cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '');
  return `<${tag}${span} style="${escapeHtml(style)}">${serializeChildren()}</${tag}>`;
};

/** Serialize a run of inline children; the first text node is at block start. */
const serializeInlines = (
  children: SlateNode[],
  doc: SlateNode[],
  opts: SerializeOptions,
  table?: TableElement,
  rowIndex?: number
): string =>
  children
    .map((child, i) =>
      isText(child) ? serializeText(child, opts, i === 0) : serializeNode(child, doc, opts, table, rowIndex)
    )
    .join('');

const serializeNode = (
  node: SlateNode,
  doc: SlateNode[],
  opts: SerializeOptions,
  table?: TableElement,
  rowIndex?: number
): string => {
  if (isText(node)) return serializeText(node, opts, false);

  const children = () => serializeInlines(node.children as SlateNode[], doc, opts, table, rowIndex);
  const styleAttr = blockStyle(node, opts);

  switch (node.type) {
    case 'heading-one':
      return `<h1${styleAttr}>${children()}</h1>`;
    case 'heading-two':
      return `<h2${styleAttr}>${children()}</h2>`;
    case 'heading-three':
      return `<h3${styleAttr}>${children()}</h3>`;
    case 'block-quote':
      // Explicit shading + a real serif/sans font so Word/Pandoc render a
      // standard indented quote, never a monospace "code" block.
      return `<blockquote style="border-left: 4px solid #cccccc; margin-left: 0; padding: 8px 16px; background-color: #f3f4f6; font-style: italic; font-family: 'Calibri', Arial, sans-serif;">${children()}</blockquote>`;
    case 'bulleted-list':
      return `<ul${styleAttr}>${children()}</ul>`;
    case 'numbered-list':
      return `<ol${styleAttr}>${children()}</ol>`;
    case 'list-item': {
      // Flatten a wrapping paragraph (our list items often hold a paragraph)
      // so html-to-docx sees `<li>text</li>` and keeps ordered vs. unordered
      // numbering intact instead of collapsing everything to bullets.
      const parts = (node.children as SlateNode[])
        .map(child => {
          if (!isText(child) && child.type === 'paragraph') {
            return serializeInlines(child.children as SlateNode[], doc, opts, table, rowIndex);
          }
          return isText(child) ? serializeText(child, opts, false) : serializeNode(child, doc, opts, table, rowIndex);
        })
        .join('');
      return `<li${styleAttr}>${parts}</li>`;
    }
    case 'check-list-item': {
      // A real checkbox glyph keeps the to-do readable in Word, PDF and Pandoc;
      // the data attribute lets our own importer restore the live checklist.
      const glyph = node.checked ? '☑' : '☐';
      const done = node.checked ? ' style="text-decoration: line-through; color: #6b7280;"' : '';
      const attrs = ` class="scribe-checklist" data-checked="${node.checked ? 'true' : 'false'}"`;
      return `<p${attrs}${styleAttr}>${glyph}\u00a0<span${done}>${children()}</span></p>`;
    }
    case 'link':
      return `<a href="${escapeHtml(node.url)}">${children()}</a>`;
    case 'image': {
      const width = cssSize(node.width);
      const height = cssSize(node.height);
      // max-width breaks html-to-docx's explicit-width parsing; only emit it
      // for browser-rendered targets (HTML/PDF/Pandoc).
      let style = opts.docx ? '' : 'max-width: 100%;';
      if (width) style += `width: ${width};`;
      if (height && height !== 'auto') style += `height: ${height};`;
      const alt = node.alt ? ` alt="${escapeHtml(node.alt)}"` : '';
      const styleAttrStr = style ? ` style="${escapeHtml(style)}"` : '';
      // Wrap in a paragraph: html-to-docx only embeds images that live inside a
      // block, so a bare top-level <img> would silently vanish from the .docx.
      return `<p style="text-align: center;"><img src="${escapeHtml(node.url)}"${alt}${styleAttrStr} /></p>`;
    }
    case 'horizontal-rule':
      return opts.docx
        ? `<p style="text-align: center;"><span style="color: #999999;">${HR_GLYPH_LINE}</span></p>`
        : '<hr />';
    case 'page-break':
      // html-to-docx and printToPDF both honor this CSS marker; `break-after`
      // is the modern alias Chromium (PDF) prefers.
      return '<div class="page-break" style="page-break-after: always; break-after: page;"></div>';
    case 'table': {
      const rows = node.children
        .map((row, i) => serializeNode(row, doc, opts, node, i))
        .join('');
      return `<table style="border-collapse: collapse; width: 100%;">${rows}</table>`;
    }
    case 'table-row':
      return `<tr>${node.children
        .map(cell => {
          // Striped tables are a UI style; bake it into the export.
          const striped = table?.tableStyle === 'striped' && rowIndex !== undefined && rowIndex % 2 === 1;
          const cellNode: TableCellElement =
            striped && !cell.backgroundColor ? { ...cell, backgroundColor: '#f3f4f6' } : cell;
          return serializeCell(cellNode, () => {
            const kids = cellNode.children as SlateNode[];
            return kids.some(isText)
              ? serializeInlines(kids, doc, opts)
              : kids.map(c => serializeNode(c, doc, opts)).join('');
          });
        })
        .join('')}</tr>`;
    case 'table-of-contents':
      return serializeToc(doc);
    case 'footnote':
      return `<sup>[${node.number}]</sup>`;
    case 'footnote-content':
      return `<p style="font-size: 12px;">${node.number}. ${children()}</p>`;
    case 'footnote-container':
      return `<div><hr />${children()}</div>`;
    case 'citation':
      return `<span>(${children()})</span>`;
    case 'icon':
      // Lucide icons are UI-only; exports drop them rather than emitting markup
      // that Word cannot render.
      return '';
    case 'table-cell':
      // Reached only if a cell appears outside a row; serialize its content.
      return children();
    case 'paragraph':
    default:
      return `<p${styleAttr}>${children()}</p>`;
  }
};

// --- @page CSS (size, margins, header and footer) --------------------------

const cssString = (value: string): string =>
  `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

/** CSS `content` value for header/footer text with live page counters. */
const marginBoxContent = (text: string): string =>
  tokenizeHeaderFooter(text)
    .map(part =>
      part.kind === 'text' ? cssString(part.value) : part.kind === 'page' ? 'counter(page)' : 'counter(pages)'
    )
    .join(' ') || '""';

const marginBox = (position: 'top' | 'bottom', align: string, text: string): string => {
  if (!text.trim()) return '';
  const box = `${position}-${align === 'left' ? 'left' : align === 'right' ? 'right' : 'center'}`;
  return (
    `@${box} { content: ${marginBoxContent(text)}; font-family: Calibri, Arial, sans-serif; ` +
    `font-size: 10pt; color: #444444; vertical-align: ${position === 'top' ? 'bottom' : 'top'}; ` +
    `padding-${position === 'top' ? 'bottom' : 'top'}: 0.2in; }`
  );
};

export const pageCss = (settings: DocSettings): string => {
  const { page, headerFooter: hf } = settings;
  const { width, height } = pageDimensions(page);
  const m = page.margins;
  const boxes = marginBox('top', hf.headerAlign, hf.headerText) + marginBox('bottom', hf.footerAlign, hf.footerText);
  let css =
    `@page { size: ${width}in ${height}in; margin: ${m.top}in ${m.right}in ${m.bottom}in ${m.left}in; ${boxes} }`;
  if (hf.differentFirstPage && boxes) {
    const blank = (['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const)
      .map(b => `@${b} { content: none; }`)
      .join(' ');
    css += ` @page :first { ${blank} }`;
  }
  return css;
};

/** HTML for the docx header/footer parts (tokens become PAGE fields later). */
export const headerFooterHtml = (hf: HeaderFooter, which: 'header' | 'footer'): string | null => {
  const text = which === 'header' ? hf.headerText : hf.footerText;
  const align = which === 'header' ? hf.headerAlign : hf.footerAlign;
  if (!text.trim()) return null;
  const body = tokenizeHeaderFooter(text)
    .map(part =>
      part.kind === 'text'
        ? escapeHtml(part.value).replace(/ {2,}/g, run => '\u00a0'.repeat(run.length))
        : part.kind === 'page'
          ? DOCX_PAGE_TOKEN
          : DOCX_PAGES_TOKEN
    )
    .join('');
  return `<p style="text-align: ${align}; font-size: 10pt;">${body}</p>`;
};

export const generateBodyHtml = (nodes: SlateNode[], opts: SerializeOptions = {}): string =>
  nodes.map(node => serializeNode(node, nodes, opts)).join('');

export const generateHtmlString = (
  nodes: SlateNode[],
  title = 'Document',
  opts: SerializeOptions = {}
): string => {
  const body = generateBodyHtml(nodes, opts);
  const settings = opts.settings ? normalizeSettings(opts.settings) : null;
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    `<title>${escapeHtml(title)}</title>` +
    // Force a white page with black default text so PDF/ODT exports never
    // inherit the editor's dark-mode inversion (white-on-white).
    '<style>' +
    (settings && !opts.docx ? pageCss(settings) : '') +
    'body { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 12pt; color: #000000; background: #ffffff; tab-size: 0.5in; margin: 0; }' +
    'img { max-width: 100%; }' +
    'table { border-collapse: collapse; margin: 0 0 0.5em; }' +
    'p { margin: 0 0 0.5em; }' +
    // Same heading and list metrics as the editor (WYSIWYG).
    'h1, h2, h3 { margin: 0 0 0.4em; line-height: 1.2; } h1 { font-size: 2em; } h2 { font-size: 1.5em; } h3 { font-size: 1.17em; }' +
    'ul, ol { padding-left: 40px; margin: 0 0 0.5em; } li ul, li ol { margin: 0; } li > p { margin: 0; }' +
    'ul ul { list-style-type: circle; } ul ul ul { list-style-type: square; } ol ol { list-style-type: lower-alpha; } ol ol ol { list-style-type: lower-roman; }' +
    // Opened in a browser (.html export), show a readable page column.
    '@media screen { body { max-width: 7in; margin: 0.75in auto; padding: 0 0.5in; } }' +
    '</style>' +
    `</head><body>${body}</body></html>`
  );
};
