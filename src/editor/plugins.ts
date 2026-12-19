import { Editor, Element as SlateElement, Node, Path, Range, Text, Transforms } from 'slate';
import { HistoryEditor } from 'slate-history';
import isUrl from 'is-url';
import { v4 as uuidv4 } from 'uuid';
import { CustomElement } from '../CustomTypes';
import {
  LIST_TYPES,
  asNewUndoStep,
  changeIndent,
  closest,
  closestListItem,
  currentTextBlock,
  insertHorizontalRule,
  insertImage,
  isBlockEmpty,
  liftListItem,
} from './commands';
import { htmlToSlate } from './deserializeHtml';
import { wrapLink } from './formatting';

/**
 * Editor behaviors layered on Slate:
 * - inline/void element types and structural normalization
 * - Enter / Backspace that behave like Word & Google Docs in lists,
 *   checklists, headings, quotes and table cells
 * - Markdown-style shortcuts and autocorrect (switchable in Settings)
 * - rich paste (HTML from browsers/Word/Docs) and pasted images
 * - undo/redo that can never corrupt the document
 */

export interface EditorOptions {
  markdownShortcuts: boolean;
  smartQuotes: boolean;
  dashes: boolean;
  capitalize: boolean;
  symbols: boolean;
  /** Called when something could not be done (shown as a toast). */
  notify?: (message: string) => void;
}

const DEFAULT_OPTIONS: EditorOptions = {
  markdownShortcuts: true,
  smartQuotes: true,
  dashes: true,
  capitalize: true,
  symbols: true,
};

const OPTIONS = new WeakMap<Editor, EditorOptions>();

export const setEditorOptions = (editor: Editor, options: Partial<EditorOptions>): void => {
  OPTIONS.set(editor, { ...(OPTIONS.get(editor) ?? DEFAULT_OPTIONS), ...options });
};
const optionsOf = (editor: Editor): EditorOptions => OPTIONS.get(editor) ?? DEFAULT_OPTIONS;

const isEl = (n: unknown): n is CustomElement => SlateElement.isElement(n);

const INLINE_TYPES = ['link', 'footnote', 'citation', 'icon'];
const VOID_TYPES = ['image', 'horizontal-rule', 'footnote', 'icon', 'page-break', 'table-of-contents'];

const isValidUrl = (value: string): boolean => {
  if (/\s/.test(value.trim())) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:';
  } catch {
    return false;
  }
};

/** Text of the current block from its start up to the caret. */
const textBeforeCaret = (editor: Editor): { text: string; blockPath: Path } | null => {
  const { selection } = editor;
  if (!selection || !Range.isCollapsed(selection)) return null;
  const block = currentTextBlock(editor);
  if (!block) return null;
  const start = Editor.start(editor, block[1]);
  return { text: Editor.string(editor, { anchor: start, focus: selection.anchor }), blockPath: block[1] };
};

/** Replace the `length` characters just before the caret with `replacement`. */
const replaceBeforeCaret = (editor: Editor, length: number, replacement: string, skip = 0): void => {
  const { selection } = editor;
  if (!selection) return;
  let end = selection.anchor;
  for (let i = 0; i < skip; i++) end = Editor.before(editor, end, { unit: 'character' }) ?? end;
  let start = end;
  for (let i = 0; i < length; i++) start = Editor.before(editor, start, { unit: 'character' }) ?? start;
  // Keep the caret where the user is typing (after any skipped characters).
  const caret = Editor.pointRef(editor, selection.anchor);
  Transforms.insertText(editor, replacement, { at: { anchor: start, focus: end } });
  const point = caret.unref();
  if (point) Transforms.select(editor, point);
};

// --- Markdown shortcuts -------------------------------------------------------

type MdRule =
  | { block: CustomElement['type'] }
  | { list: 'bulleted-list' | 'numbered-list' }
  | { check: boolean };

const MD_RULES: Record<string, MdRule> = {
  '#': { block: 'heading-one' },
  '##': { block: 'heading-two' },
  '###': { block: 'heading-three' },
  '>': { block: 'block-quote' },
  '-': { list: 'bulleted-list' },
  '*': { list: 'bulleted-list' },
  '+': { list: 'bulleted-list' },
  '1.': { list: 'numbered-list' },
  '1)': { list: 'numbered-list' },
  '[]': { check: false },
  '[ ]': { check: false },
  '[x]': { check: true },
};

const applyMarkdownShortcut = (editor: Editor, marker: string, blockPath: Path): boolean => {
  const rule = MD_RULES[marker];
  if (!rule) return false;
  const block = Node.get(editor, blockPath) as CustomElement;
  if (block.type !== 'paragraph' || closest(editor, 'table-cell') || closest(editor, 'list-item')) return false;

  // Type the space for real first, then convert as a separate undo step, so
  // Ctrl+Z turns "# " back into literal text (like Word / Google Docs).
  Transforms.insertText(editor, ' ');
  asNewUndoStep(editor, () => {
    Editor.withoutNormalizing(editor, () => {
      const start = Editor.start(editor, blockPath);
      Transforms.delete(editor, { at: { anchor: start, focus: editor.selection!.anchor } });
      if ('block' in rule) {
        Transforms.setNodes(editor, { type: rule.block } as Partial<CustomElement>, { at: blockPath });
      } else if ('check' in rule) {
        Transforms.setNodes(editor, { type: 'check-list-item', checked: rule.check } as Partial<CustomElement>, {
          at: blockPath,
        });
      } else {
        Transforms.setNodes(editor, { type: 'list-item' } as Partial<CustomElement>, { at: blockPath });
        Transforms.wrapNodes(editor, { type: rule.list, children: [] } as unknown as CustomElement, { at: blockPath });
      }
    });
  });
  return true;
};

// --- Autocorrect --------------------------------------------------------------

const SYMBOL_REPLACEMENTS: [string, string][] = [
  ['(c)', '©'],
  ['(C)', '©'],
  ['(r)', '®'],
  ['(R)', '®'],
  ['(tm)', '™'],
  ['(TM)', '™'],
  ['->', '→'],
  ['<-', '←'],
  ['=>', '⇒'],
  ['...', '…'],
];

/** Abbreviations that end in a period without ending a sentence. */
const ABBREVIATIONS = new Set([
  'e.g', 'i.e', 'etc', 'vs', 'mr', 'mrs', 'ms', 'dr', 'st', 'jr', 'sr', 'no', 'approx', 'fig', 'p', 'pp',
  'prof', 'inc', 'ltd', 'co', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
]);

const inCode = (editor: Editor): boolean => {
  try {
    return !!Editor.marks(editor)?.code;
  } catch {
    return false;
  }
};

/** Returns true when it handled the insertion. */
const autocorrect = (editor: Editor, text: string, insertText: (t: string) => void): boolean => {
  const opts = optionsOf(editor);
  if (text.length !== 1 || inCode(editor)) return false;
  const ctx = textBeforeCaret(editor);
  if (!ctx) return false;
  const before = ctx.text;

  // Smart quotes: “ ” ‘ ’ (an apostrophe inside a word is a closing ’).
  if (opts.smartQuotes && (text === '"' || text === "'")) {
    const opening = before === '' || /[\s([{\u2014\u2013-]$/.test(before);
    const curly = text === '"' ? (opening ? '“' : '”') : opening ? '‘' : '’';
    insertText(text);
    asNewUndoStep(editor, () => replaceBeforeCaret(editor, 1, curly));
    return true;
  }

  // Capitalize the first letter of a sentence.
  if (opts.capitalize && /^[a-z]$/.test(text)) {
    const atStart = before.trim() === '' && !closest(editor, 'table-cell');
    const afterSentence = /[.!?]["'”’)\]]*\s+$/.test(before);
    if (atStart || afterSentence) {
      const lastWord = (before.match(/(\S+)[.!?]["'”’)\]]*\s+$/)?.[1] ?? '').toLowerCase().replace(/^[("'“‘[]+/, '');
      const isAbbreviation = ABBREVIATIONS.has(lastWord) || /^[a-z]$/.test(lastWord) || /\d$/.test(lastWord);
      if (atStart || !isAbbreviation) {
        insertText(text);
        asNewUndoStep(editor, () => replaceBeforeCaret(editor, 1, text.toUpperCase()));
        return true;
      }
    }
  }

  // "i" on its own is always "I".
  if (opts.capitalize && /[\s.,!?;:]/.test(text) && /(^|\s)i$/.test(before)) {
    insertText(text);
    asNewUndoStep(editor, () => replaceBeforeCaret(editor, 1, 'I', 1));
    return true;
  }

  // "--" between words becomes an em dash once the next character is typed.
  if (opts.dashes && text !== '-' && /(^|[^-])--$/.test(before) && before.length > 2) {
    insertText(text);
    asNewUndoStep(editor, () => replaceBeforeCaret(editor, 2, '—', 1));
    return true;
  }

  // Symbols: (c) © · (tm) ™ · -> → · ... …
  if (opts.symbols) {
    const candidate = before + text;
    for (const [from, to] of SYMBOL_REPLACEMENTS) {
      if (candidate.endsWith(from)) {
        if (from === '...' && candidate.endsWith('....')) continue;
        insertText(text);
        asNewUndoStep(editor, () => replaceBeforeCaret(editor, from.length, to));
        return true;
      }
    }
  }
  return false;
};

// --- Paste ----------------------------------------------------------------------

const readImageFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

// --- The plugin ---------------------------------------------------------------

export const withPlugins = (editor: Editor): Editor => {
  const { insertData, insertText, insertBreak, deleteBackward, isInline, isVoid, normalizeNode } = editor;

  editor.isInline = element => INLINE_TYPES.includes(element.type) || isInline(element);
  editor.isVoid = element => VOID_TYPES.includes(element.type) || isVoid(element);

  editor.insertText = text => {
    if (text && text.length > 8 && (isUrl(text) || isValidUrl(text))) {
      wrapLink(editor, text.trim());
      return;
    }
    const { selection } = editor;
    if (selection && Range.isCollapsed(selection)) {
      const opts = optionsOf(editor);
      if (text === ' ' && opts.markdownShortcuts && !inCode(editor)) {
        const ctx = textBeforeCaret(editor);
        if (ctx && MD_RULES[ctx.text] && applyMarkdownShortcut(editor, ctx.text, ctx.blockPath)) return;
      }
      if (autocorrect(editor, text, t => insertText(t))) return;
    }
    insertText(text);
  };

  editor.insertData = data => {
    // Our own copy/paste (Slate fragment) keeps everything exactly.
    if (data.types.includes('application/x-slate-fragment')) {
      insertData(data);
      return;
    }
    // Pasted images (screenshots, copied pictures).
    const images = Array.from(data.files ?? []).filter(f => f.type.startsWith('image/'));
    if (images.length > 0) {
      images.forEach(file =>
        readImageFile(file)
          .then(url => insertImage(editor, url))
          .catch(() => optionsOf(editor).notify?.('That image could not be pasted.'))
      );
      return;
    }
    const text = data.getData('text/plain');
    if (text && !text.includes('\n') && (isUrl(text.trim()) || isValidUrl(text))) {
      wrapLink(editor, text.trim());
      return;
    }
    // Rich text from browsers, Word, Google Docs: keep its formatting.
    const html = data.getData('text/html');
    if (html && html.trim()) {
      try {
        const nodes = htmlToSlate(html);
        if (nodes.length > 0) {
          Transforms.insertFragment(editor, nodes as CustomElement[]);
          return;
        }
      } catch (error) {
        console.warn('Rich paste failed; pasting as plain text.', error);
      }
    }
    insertData(data);
  };

  editor.insertBreak = () => {
    const { selection } = editor;
    if (!selection) return insertBreak();
    if (!Range.isCollapsed(selection)) Transforms.delete(editor);

    const block = currentTextBlock(editor);
    if (!block) return insertBreak();
    const [blockNode, blockPath] = block;
    const empty = isBlockEmpty(editor, blockPath);

    // "---" + Enter draws a horizontal line.
    if (
      optionsOf(editor).markdownShortcuts &&
      blockNode.type === 'paragraph' &&
      /^(-{3,}|\*{3,}|_{3,})$/.test(Editor.string(editor, blockPath)) &&
      !closest(editor, 'table-cell') &&
      !closest(editor, 'list-item')
    ) {
      Editor.withoutNormalizing(editor, () => {
        Transforms.delete(editor, { at: Editor.range(editor, blockPath) });
        Transforms.select(editor, Editor.start(editor, blockPath));
        insertHorizontalRule(editor);
        const hrPath = Path.next(blockPath);
        // The now-empty paragraph above the rule is dropped.
        if (Node.has(editor, blockPath) && isBlockEmpty(editor, blockPath) && Node.has(editor, hrPath)) {
          Transforms.removeNodes(editor, { at: blockPath });
        }
      });
      return;
    }

    // Lists: Enter on an empty item leaves the list (or one nesting level).
    const listItem = closestListItem(editor);
    if (listItem) {
      if (empty) {
        liftListItem(editor);
        return;
      }
      Transforms.splitNodes(editor, { always: true, match: n => isEl(n) && n.type === 'list-item' });
      return;
    }

    if (blockNode.type === 'check-list-item') {
      if (empty) {
        Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: blockPath });
        Transforms.unsetNodes(editor, 'checked', { at: blockPath });
        return;
      }
      insertBreak();
      // A new to-do starts unchecked.
      const next = currentTextBlock(editor);
      if (next && next[0].type === 'check-list-item') {
        Transforms.setNodes(editor, { checked: false } as Partial<CustomElement>, { at: next[1] });
      }
      return;
    }

    // Table cells holding plain text: Enter adds a line inside the cell
    // instead of splitting the cell in two.
    const cell = closest(editor, 'table-cell');
    if (cell && Path.equals(cell[1], blockPath)) {
      insertText('\n');
      return;
    }

    if (blockNode.type === 'block-quote' && empty) {
      Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: blockPath });
      return;
    }

    // After a heading, the next line is normal text.
    if (blockNode.type.startsWith('heading')) {
      const atEnd = Editor.isEnd(editor, editor.selection!.anchor, blockPath);
      insertBreak();
      if (atEnd) {
        const next = currentTextBlock(editor);
        if (next && next[0].type.startsWith('heading')) {
          Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: next[1] });
          Transforms.unsetNodes(editor, 'id', { at: next[1] });
        }
      }
      return;
    }

    insertBreak();
    // A paragraph split in two keeps its id-free props but never duplicates a heading id.
    const next = currentTextBlock(editor);
    if (next && (next[0] as { id?: string }).id && (blockNode as { id?: string }).id === (next[0] as { id?: string }).id) {
      Transforms.setNodes(editor, { id: uuidv4() } as Partial<CustomElement>, { at: next[1] });
    }
  };

  editor.deleteBackward = unit => {
    const { selection } = editor;
    if (unit === 'character' && selection && Range.isCollapsed(selection)) {
      const block = currentTextBlock(editor);
      if (block && Editor.isStart(editor, selection.anchor, block[1])) {
        const [node, path] = block;
        const props = node as CustomElement & { firstLineIndent?: boolean; hangingIndent?: boolean; indent?: number };
        // Like Word: Backspace at the start of a line first removes its indentation.
        if (props.firstLineIndent) {
          Transforms.unsetNodes(editor, 'firstLineIndent', { at: path });
          return;
        }
        if (props.hangingIndent) {
          Transforms.unsetNodes(editor, 'hangingIndent', { at: path });
          return;
        }
        // ...and removes a bullet / checkbox before merging lines.
        const listItem = closestListItem(editor);
        if (listItem && Editor.isStart(editor, selection.anchor, listItem[1])) {
          liftListItem(editor);
          return;
        }
        if (node.type === 'check-list-item') {
          Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: path });
          Transforms.unsetNodes(editor, 'checked', { at: path });
          return;
        }
        if ((props.indent ?? 0) > 0 && !closest(editor, 'table-cell')) {
          changeIndent(editor, -1);
          return;
        }
      }
    }
    deleteBackward(unit);
  };

  editor.normalizeNode = entry => {
    const [node, path] = entry;

    // The editor must never be completely empty.
    if (Editor.isEditor(node) && node.children.length === 0) {
      Transforms.insertNodes(editor, { type: 'paragraph', children: [{ text: '' }] }, { at: [0] });
      return;
    }

    if (isEl(node)) {
      // Headings carry stable ids so the TOC, outline and anchors can target them.
      if (node.type.startsWith('heading') && !(node as { id?: string }).id) {
        Transforms.setNodes(editor, { id: uuidv4() } as Partial<CustomElement>, { at: path });
        return;
      }

      // Checklist items always have a boolean `checked`.
      if (node.type === 'check-list-item' && typeof (node as { checked?: unknown }).checked !== 'boolean') {
        Transforms.setNodes(editor, { checked: false } as Partial<CustomElement>, { at: path });
        return;
      }

      // A list item outside any list becomes normal text again.
      if (node.type === 'list-item') {
        const parent = Node.parent(editor, path);
        if (!isEl(parent) || !LIST_TYPES.includes(parent.type)) {
          if (node.children.every(c => Text.isText(c) || editor.isInline(c as CustomElement))) {
            Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: path });
          } else {
            Transforms.unwrapNodes(editor, { at: path });
          }
          return;
        }
      }

      // A list only holds list items.
      if (LIST_TYPES.includes(node.type)) {
        for (const [child, childPath] of Node.children(editor, path)) {
          if (isEl(child) && child.type !== 'list-item' && !editor.isInline(child)) {
            if (LIST_TYPES.includes(child.type)) {
              Transforms.wrapNodes(editor, { type: 'list-item', children: [] } as unknown as CustomElement, { at: childPath });
            } else {
              Transforms.setNodes(editor, { type: 'list-item' } as Partial<CustomElement>, { at: childPath });
            }
            return;
          }
          if (Text.isText(child) || (isEl(child) && editor.isInline(child))) {
            Transforms.wrapNodes(editor, { type: 'list-item', children: [] } as unknown as CustomElement, { at: childPath });
            return;
          }
        }
      }

      // The TOC is a void block whose entries are derived at render time;
      // collapse any legacy (pre-void) children down to a single empty text.
      if (node.type === 'table-of-contents') {
        if (node.children.length !== 1 || !Text.isText(node.children[0]) || node.children[0].text !== '') {
          Transforms.removeNodes(editor, { at: path });
          Transforms.insertNodes(editor, { type: 'table-of-contents', children: [{ text: '' }] }, { at: path });
          return;
        }
      }

      if (node.type === 'footnote-container' && path.length === 1 && path[0] < editor.children.length - 1) {
        Transforms.moveNodes(editor, { at: path, to: [editor.children.length] });
        return;
      }

      // A footnote is an inline void; if its block is the document's last,
      // append a trailing paragraph at the END (never at the live caret) so
      // the cursor can escape past the marker.
      if (node.type === 'footnote' && editor.children.length - 1 === path[0]) {
        Transforms.insertNodes(editor, { type: 'paragraph', children: [{ text: '' }] }, { at: [editor.children.length] });
        return;
      }

      // Tables hold rows, rows hold cells. Anything misplaced is wrapped into
      // a cell (never deleted) so no content is lost.
      if (node.type === 'table') {
        if (node.children.length === 0) {
          Transforms.removeNodes(editor, { at: path });
          return;
        }
        for (const [row, rowPath] of Node.children(editor, path)) {
          if (!isEl(row) || row.type !== 'table-row') {
            if (isEl(row) && row.type !== 'table-cell' && !editor.isInline(row)) {
              Transforms.wrapNodes(editor, { type: 'table-cell', children: [] } as unknown as CustomElement, { at: rowPath });
            }
            Transforms.wrapNodes(editor, { type: 'table-row', children: [] } as unknown as CustomElement, { at: rowPath });
            return;
          }
        }
      }
      if (node.type === 'table-row') {
        for (const [cell, cellPath] of Node.children(editor, path)) {
          if (!isEl(cell) || cell.type !== 'table-cell') {
            Transforms.wrapNodes(editor, { type: 'table-cell', children: [] } as unknown as CustomElement, { at: cellPath });
            return;
          }
        }
      }
    }

    // A document must end with an editable line (not a table/image/rule).
    if (Editor.isEditor(node)) {
      const last = node.children[node.children.length - 1];
      if (isEl(last) && (last.type === 'table' || editor.isVoid(last) || last.type === 'footnote-container' && node.children.length === 1)) {
        Transforms.insertNodes(editor, { type: 'paragraph', children: [{ text: '' }] }, { at: [node.children.length] });
        return;
      }
    }

    normalizeNode(entry);
  };

  return editor;
};

/**
 * Undo/redo can never leave a broken document: if a step fails, restore
 * exactly what was there before it and drop that step. Apply AFTER withHistory.
 */
export const withSafeHistory = (editor: Editor): Editor => {
  if (!HistoryEditor.isHistoryEditor(editor)) return editor;
  const { undo, redo } = editor;
  const guard = (fn: () => void, stack: 'undos' | 'redos', label: 'Undo' | 'Redo') => () => {
    const children = editor.children;
    const selection = editor.selection;
    try {
      fn();
    } catch (error) {
      console.error(`${label} failed; restoring the document.`, error);
      editor.children = children;
      editor.selection = selection;
      editor.history[stack].pop();
      editor.onChange();
      optionsOf(editor).notify?.(`That step couldn't be ${label === 'Undo' ? 'undone' : 'redone'}. Your document is unchanged.`);
    }
  };
  editor.undo = guard(undo, 'undos', 'Undo');
  editor.redo = guard(redo, 'redos', 'Redo');
  return editor;
};
