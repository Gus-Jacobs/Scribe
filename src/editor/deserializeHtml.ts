 
import { INDENT_STEP_IN, PX_PER_IN } from '../shared/document';

/**
 * HTML -> Slate deserializer. Drives every html-import path: .md, .html,
 * the Pandoc formats (.odt, .rtf, .epub, .tex), and pasting rich text from
 * browsers, Word and Google Docs. Works on a DOM (DOMParser in the app,
 * jsdom in tests).
 */

const INLINE_TYPES = new Set(['link', 'footnote', 'citation', 'icon']);
export const isImportInline = (n: any): boolean => !!n && (n.text !== undefined || INLINE_TYPES.has(n.type));

/**
 * Group a mixed run of inline + block children into all-block children
 * (wrapping stray inline runs in paragraphs) so Slate never sees a block and
 * inline as siblings.
 */
export const ensureImportBlocks = (kids: any[]): any[] => {
  const blocks: any[] = [];
  let currentInline: any[] = [];
  const flush = () => {
    if (currentInline.length > 0) {
      // Drop whitespace-only runs between blocks (source-code indentation).
      if (currentInline.some(c => c.text === undefined || c.text.trim() !== '')) {
        blocks.push({ type: 'paragraph', children: currentInline });
      }
      currentInline = [];
    }
  };
  kids.forEach(child => {
    if (isImportInline(child)) currentInline.push(child);
    else {
      flush();
      blocks.push(child);
    }
  });
  flush();
  return blocks.length > 0 ? blocks : [{ type: 'paragraph', children: [{ text: '' }] }];
};

/** Length in CSS px from a style value (px, pt, in, cm, em at 16px). */
const toPx = (value: string | undefined | null): number => {
  if (!value) return 0;
  const m = String(value).trim().match(/^(-?[\d.]+)(px|pt|in|cm|mm|em|rem)?$/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case 'pt': return (n * 96) / 72;
    case 'in': return n * 96;
    case 'cm': return (n * 96) / 2.54;
    case 'mm': return (n * 96) / 25.4;
    case 'em':
    case 'rem': return n * 16;
    default: return n;
  }
};

const STEP_PX = INDENT_STEP_IN * PX_PER_IN;

interface Ctx {
  /** Inside white-space: pre / pre-wrap: keep spaces, tabs and newlines. */
  pre: boolean;
}

const deserialize = (el: any, markAttributes: any, ctx: Ctx): any => {
  if (el.nodeType === 3) {
    let text: string = el.textContent ?? '';
    if (!ctx.pre) {
      // HTML whitespace rules: newlines/tabs/runs of spaces collapse to one
      // space. Non-breaking spaces (how we export deliberate spacing) are kept
      // as-is until `finalize`, so they survive block-edge trimming.
      text = text.replace(/[ \t\n\r\f]+/g, ' ');
    } else {
      // Preformatted: every space is meaningful.
      text = text.replace(/\r\n?/g, '\n').replace(/ /g, '\u00a0');
    }
    if (text === '') return null;
    return { text, ...markAttributes };
  }
  if (el.nodeType !== 1) return null;

  const nodeAttributes: any = { ...markAttributes };
  const nodeName = el.nodeName.toUpperCase();

  if (['STRONG', 'B'].includes(nodeName)) nodeAttributes.bold = true;
  if (['EM', 'I', 'CITE', 'VAR', 'DFN'].includes(nodeName)) nodeAttributes.italic = true;
  if (['U', 'INS'].includes(nodeName)) nodeAttributes.underline = true;
  if (['S', 'STRIKE', 'DEL'].includes(nodeName)) nodeAttributes.strikethrough = true;
  if (['CODE', 'TT', 'KBD', 'SAMP'].includes(nodeName)) nodeAttributes.code = true;
  if (nodeName === 'SUP') nodeAttributes.superscript = true;
  if (nodeName === 'SUB') nodeAttributes.subscript = true;

  const style = el.style;
  let pre = ctx.pre || nodeName === 'PRE';
  if (style) {
    // Explicit CSS wins over the tag (Google Docs wraps everything in <b
    // style="font-weight:normal">).
    const weight = style.fontWeight;
    if (weight === 'bold' || weight === 'bolder' || parseInt(weight, 10) >= 600) nodeAttributes.bold = true;
    else if (weight === 'normal' || weight === 'lighter' || (parseInt(weight, 10) > 0 && parseInt(weight, 10) < 600)) {
      delete nodeAttributes.bold;
    }
    if (style.fontStyle === 'italic' || style.fontStyle === 'oblique') nodeAttributes.italic = true;
    else if (style.fontStyle === 'normal') delete nodeAttributes.italic;
    const decoration = `${style.textDecoration || ''} ${style.textDecorationLine || ''}`;
    if (decoration.includes('underline')) nodeAttributes.underline = true;
    if (decoration.includes('line-through')) nodeAttributes.strikethrough = true;
    if (style.color && !/^(inherit|initial|currentcolor|windowtext)$/i.test(style.color)) {
      nodeAttributes.color = style.color;
    }
    const bg = style.backgroundColor;
    if (bg && !/^(transparent|inherit|initial|rgba\(0, 0, 0, 0\))$/i.test(bg)) nodeAttributes.backgroundColor = bg;
    if (style.fontFamily) {
      const family = style.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
      if (family && !/^(inherit|initial|serif|sans-serif|monospace)$/i.test(family)) nodeAttributes.fontFamily = family;
    }
    if (style.fontSize) {
      const px = toPx(style.fontSize);
      const pt = /pt$/.test(style.fontSize) ? parseFloat(style.fontSize) : (px * 72) / 96;
      if (pt > 0 && pt < 400) nodeAttributes.fontSize = Math.round(pt * 2) / 2;
    }
    if (style.verticalAlign === 'super') nodeAttributes.superscript = true;
    if (style.verticalAlign === 'sub') nodeAttributes.subscript = true;
    if (/^pre/.test(style.whiteSpace || '') || style.whiteSpace === 'break-spaces') pre = true;
    else if (style.whiteSpace === 'normal' || style.whiteSpace === 'nowrap') pre = false;
  }

  const childCtx: Ctx = { pre };
  let children = Array.from(el.childNodes as ArrayLike<any>)
    .map((node: any) => deserialize(node, nodeAttributes, childCtx))
    .flat()
    .filter(Boolean);

  if (children.length === 0) children = [{ text: '' }];

  // Block-level layout props pulled from inline CSS (Pandoc/HTML/Word emit these).
  const blockProps: any = {};
  if (style) {
    if (['left', 'center', 'right', 'justify'].includes(style.textAlign)) blockProps.align = style.textAlign;
    const lh = parseFloat(style.lineHeight);
    if (!isNaN(lh) && lh > 0 && lh < 10 && !/px|pt/.test(style.lineHeight)) blockProps.lineHeight = lh;
    const indentPx = toPx(style.textIndent);
    const leftPx = toPx(style.marginLeft) + toPx(style.paddingLeft);
    if (indentPx < -1) {
      blockProps.hangingIndent = true;
      const extra = Math.round((leftPx + indentPx) / STEP_PX);
      if (extra > 0) blockProps.indent = Math.min(extra, 12);
    } else {
      const steps = Math.round(leftPx / STEP_PX);
      if (steps > 0) blockProps.indent = Math.min(steps, 12);
      if (indentPx > 1) blockProps.firstLineIndent = true;
    }
  }

  /** Flatten nested blocks to inline content (block boundaries become line breaks). */
  const inlineOnly = (kids: any[]): any[] => {
    const out: any[] = [];
    kids.forEach(c => {
      if (isImportInline(c)) out.push(c);
      else if (c.children && !c.url) {
        if (out.length > 0) out.push({ text: '\n' });
        out.push(...inlineOnly(c.children));
      }
    });
    return out.length > 0 ? out : [{ text: '' }];
  };

  /**
   * A text block whose HTML contains block content (an <img> or <table> in a
   * <p>, as our own exports wrap images): keep inline runs as blocks of
   * `type` and pass real blocks through, instead of dropping them.
   */
  const textBlock = (type: string, extra: any = {}): any => {
    if (children.every(isImportInline)) return { type, ...blockProps, ...extra, children };
    const out: any[] = [];
    let run: any[] = [];
    const flush = () => {
      if (run.some(c => c.text === undefined || c.text.trim() !== '')) out.push({ type, ...blockProps, ...extra, children: run });
      run = [];
    };
    children.forEach((c: any) => {
      if (isImportInline(c)) run.push(c);
      else { flush(); out.push(c); }
    });
    flush();
    return out.length > 0 ? out : { type, ...blockProps, ...extra, children: [{ text: '' }] };
  };

  switch (nodeName) {
    case 'BODY':
    case 'DIV':
    case 'ARTICLE':
    case 'SECTION':
    case 'MAIN':
    case 'HEADER':
    case 'FOOTER':
    case 'NAV':
    case 'ASIDE':
    case 'FIGURE':
    case 'DL':
      return ensureImportBlocks(children);
    case 'P':
    case 'DT':
    case 'DD':
    case 'FIGCAPTION':
    case 'ADDRESS': {
      const cls = el.getAttribute('class') || '';
      if (cls.includes('scribe-checklist')) {
        const kids = inlineOnly(children);
        // Strip the exported checkbox glyph; keep the item's own text.
        if (kids[0]?.text !== undefined) kids[0] = { ...kids[0], text: kids[0].text.replace(/^\s*[☐☑☒]\s?/, '') };
        const checked = el.getAttribute('data-checked') === 'true';
        const cleaned = kids.map((k: any) => {
          if (!checked || k.text === undefined) return k;
          const { strikethrough: _s, color: _c, ...rest } = k;
          return rest;
        });
        return { type: 'check-list-item', checked, ...blockProps, children: cleaned };
      }
      return textBlock('paragraph');
    }
    case 'H1': return textBlock('heading-one');
    case 'H2': return textBlock('heading-two');
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6': return textBlock('heading-three');
    case 'BLOCKQUOTE':
      // Flatten any wrapping <p> (Pandoc nests quote text) so the quote
      // stays a single inline-content block, not a block-in-block.
      return { type: 'block-quote', ...blockProps, children: inlineOnly(children) };
    case 'PRE': return { type: 'paragraph', children: inlineOnly(children) };
    case 'UL':
    case 'OL': {
      const items = children.filter((c: any) => c && (c.type === 'list-item' || c.type === 'check-list-item'));
      if (items.length === 0) return ensureImportBlocks(children);
      // GitHub task lists (- [ ] item) become checklist items.
      if (items.every((c: any) => c.type === 'check-list-item')) return items;
      const listItems = items.map((c: any) =>
        c.type === 'check-list-item' ? { type: 'list-item', children: c.children } : c
      );
      return { type: nodeName === 'UL' ? 'bulleted-list' : 'numbered-list', children: listItems };
    }
    case 'LI': {
      const checkbox = el.querySelector?.(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]');
      if (checkbox) {
        return { type: 'check-list-item', checked: checkbox.hasAttribute('checked'), children: inlineOnly(children) };
      }
      const blocks = children.filter((c: any) => !isImportInline(c));
      if (blocks.length === 0) return { type: 'list-item', children };
      // Nested lists: keep text in a paragraph followed by the sub-list.
      const normalized = ensureImportBlocks(children).map((b: any) =>
        b.type === 'paragraph' || b.type === 'bulleted-list' || b.type === 'numbered-list'
          ? b
          : { type: 'paragraph', children: inlineOnly([b]) }
      );
      return { type: 'list-item', children: normalized };
    }
    case 'INPUT':
      return null; // task-list checkbox (handled by LI)
    case 'A': {
      const texts = children.filter((c: any) => c.text !== undefined || c.type === 'icon');
      const href = el.getAttribute('href') || '';
      if (!href || href.startsWith('#_ftn') || href.startsWith('#fn')) return texts.length > 0 ? texts : null;
      return { type: 'link', url: href, children: texts.length > 0 ? texts : [{ text: href }] };
    }
    case 'IMG': {
      const src = el.getAttribute('src');
      if (!src || !/^(data:|https?:|file:|blob:)/i.test(src)) return null;
      const width = parseInt(el.getAttribute('width') || '', 10) || Math.round(toPx(style?.width));
      const height = parseInt(el.getAttribute('height') || '', 10) || Math.round(toPx(style?.height));
      return {
        type: 'image',
        url: src,
        ...(el.getAttribute('alt') ? { alt: el.getAttribute('alt') } : {}),
        ...(width > 0 ? { width } : {}),
        ...(height > 0 ? { height } : {}),
        children: [{ text: '' }],
      };
    }
    case 'HR':
      return {
        type: (el.getAttribute('class') || '').includes('page-break') ? 'page-break' : 'horizontal-rule',
        children: [{ text: '' }],
      };
    case 'BR': return { text: '\n', ...nodeAttributes };
    case 'TABLE': {
      const rows = children.filter((c: any) => c && c.type === 'table-row');
      return rows.length > 0 ? { type: 'table', children: rows } : ensureImportBlocks(children);
    }
    case 'THEAD':
    case 'TBODY':
    case 'TFOOT':
      return children.filter((c: any) => c && c.type === 'table-row'); // flattened into the parent <table>
    case 'TR': {
      const cells = children.filter((c: any) => c && c.type === 'table-cell');
      return cells.length > 0 ? { type: 'table-row', children: cells } : null;
    }
    case 'TD':
    case 'TH': {
      const bg = style?.backgroundColor;
      const colSpan = parseInt(el.getAttribute('colspan') || '1', 10);
      const rowSpan = parseInt(el.getAttribute('rowspan') || '1', 10);
      const blocks = ensureImportBlocks(children);
      // A single paragraph cell is stored as plain text (like cells made in Scribe).
      const content =
        blocks.length === 1 && blocks[0].type === 'paragraph' && !blocks[0].align ? blocks[0].children : blocks;
      return {
        type: 'table-cell',
        ...(nodeName === 'TH' ? { header: true } : {}),
        ...(bg && !/transparent/i.test(bg) ? { backgroundColor: bg } : {}),
        ...(colSpan > 1 ? { colSpan } : {}),
        ...(rowSpan > 1 ? { rowSpan } : {}),
        children: content,
      };
    }
    case 'CAPTION':
    case 'COLGROUP':
    case 'COL':
    case 'STYLE':
    case 'SCRIPT':
    case 'TITLE':
    case 'META':
    case 'LINK':
    case 'HEAD':
    case 'NOSCRIPT':
    case 'TEMPLATE':
    case 'SVG':
    case 'BUTTON':
    case 'SELECT':
    case 'TEXTAREA':
      return null;
    default:
      return children;
  }
};

/**
 * Browser rendering ignores collapsible spaces at the start/end of a block
 * (source indentation). Trim those, then turn the preserved non-breaking
 * spaces into ordinary spaces for editing.
 */
const finalize = (node: any): any => {
  if (!node || typeof node !== 'object') return node;
  if (node.text !== undefined) return { ...node, text: node.text.replace(/\u00a0/g, ' ') };
  if (!Array.isArray(node.children)) return node;
  let children = node.children;
  if (children.every(isImportInline)) {
    children = children.map((c: any) => ({ ...c }));
    const first = children[0];
    const last = children[children.length - 1];
    if (first?.text !== undefined) first.text = first.text.replace(/^ +/, '');
    if (last?.text !== undefined) last.text = last.text.replace(/ +$/, '');
    if (children.length > 1) children = children.filter((c: any, i: number) => c.text !== '' || i === 0);
  }
  return { ...node, children: children.map(finalize) };
};

/** Deserialize an element (usually <body>) into raw Slate nodes (not yet finalized). */
const deserializeRaw = (el: any): any[] => {
  const result = deserialize(el, {}, { pre: false });
  return (Array.isArray(result) ? result.flat(Infinity) : [result]).filter(Boolean);
};

/**
 * Parse a full HTML string into top-level Slate blocks. Handles our own
 * exported page-break divs and Word's "mso" paste markup.
 */
export const htmlToSlate = (html: string, parser?: DOMParser): any[] => {
  const doc = (parser ?? new DOMParser()).parseFromString(html, 'text/html');
  // Our page breaks are empty divs with a CSS break; restore them.
  doc.querySelectorAll('div.page-break').forEach(div => {
    const hr = doc.createElement('hr');
    hr.className = 'page-break';
    div.replaceWith(hr);
  });
  // Word clipboard HTML: drop conditional comments' leftovers and o:p tags.
  doc.querySelectorAll('o\\:p').forEach(n => n.remove());
  // finalize runs exactly once: it trims source indentation and THEN turns
  // preserved non-breaking spaces into ordinary spaces.
  return ensureImportBlocks(deserializeRaw(doc.body)).map(finalize);
};
