import { Editor, Element as SlateElement, Node, NodeEntry, Path, Range, Text, Transforms } from 'slate';
import { HistoryEditor } from 'slate-history';
import {
  CheckListItemElement,
  CustomElement,
  CustomElementType,
  ListItemElement,
  TableCellElement,
} from '../CustomTypes';
import { insertRow } from './tableCommands';

/**
 * Editing commands shared by the ribbon, keyboard handling and plugins:
 * indentation (whole paragraph, first line, hanging), list nesting, Tab
 * navigation in tables, checklists, block styles and inserts.
 */

export const LIST_TYPES: CustomElementType[] = ['numbered-list', 'bulleted-list'];
const CONTAINER_TYPES = new Set<string>([
  'bulleted-list', 'numbered-list', 'list-item', 'table', 'table-row', 'table-cell', 'footnote-container',
]);
const MAX_INDENT = 12;

const isEl = (n: unknown): n is CustomElement => SlateElement.isElement(n);

/**
 * Blocks that directly hold text (paragraphs, headings, quotes, list item text...).
 * A list item counts when it holds text itself; one that holds a paragraph and
 * a sub-list is a container, and its paragraph is returned instead.
 */
export const textBlockEntries = (editor: Editor, at?: Range | Path): NodeEntry<CustomElement>[] => {
  const location = at ?? editor.selection;
  if (!location) return [];
  return Array.from(
    Editor.nodes<CustomElement>(editor, {
      at: location,
      mode: 'lowest',
      match: n =>
        isEl(n) &&
        Editor.isBlock(editor, n) &&
        !editor.isVoid(n) &&
        (!CONTAINER_TYPES.has(n.type) || (n.type === 'list-item' && Editor.hasInlines(editor, n))),
    })
  );
};

/** The closest text block around the caret. */
export const currentTextBlock = (editor: Editor): NodeEntry<CustomElement> | null => {
  if (!editor.selection) return null;
  const entry = Editor.above<CustomElement>(editor, {
    at: editor.selection.focus,
    match: n => isEl(n) && Editor.isBlock(editor, n) && Editor.hasInlines(editor, n as CustomElement),
  });
  return entry ?? null;
};

export const closest = (editor: Editor, type: string): NodeEntry<CustomElement> | null => {
  if (!editor.selection) return null;
  return (
    Editor.above<CustomElement>(editor, { at: editor.selection.focus, match: n => isEl(n) && n.type === type }) ?? null
  );
};

export const isCaretAtBlockStart = (editor: Editor): boolean => {
  const { selection } = editor;
  if (!selection || !Range.isCollapsed(selection)) return false;
  const block = currentTextBlock(editor);
  return !!block && Editor.isStart(editor, selection.anchor, block[1]);
};

const blockText = (editor: Editor, path: Path): string => Editor.string(editor, path);

// --- Paragraph indentation --------------------------------------------------

type Indentable = CustomElement & { indent?: number; firstLineIndent?: boolean; hangingIndent?: boolean };

export const changeIndent = (editor: Editor, delta: 1 | -1): void => {
  const entries = textBlockEntries(editor);
  Editor.withoutNormalizing(editor, () => {
    for (const [node, path] of entries) {
      if (node.type === 'list-item') continue; // lists indent by nesting
      const current = (node as Indentable).indent ?? 0;
      const next = Math.max(0, Math.min(MAX_INDENT, current + delta));
      if (next === current) continue;
      if (next === 0) Transforms.unsetNodes(editor, 'indent', { at: path });
      else Transforms.setNodes(editor, { indent: next } as Partial<CustomElement>, { at: path });
    }
  });
};

export type FirstLineMode = 'firstLine' | 'hanging';

/** Is every selected paragraph using this first-line style? */
export const isFirstLineMode = (editor: Editor, mode: FirstLineMode): boolean => {
  const entries = textBlockEntries(editor);
  if (entries.length === 0) return false;
  const key = mode === 'firstLine' ? 'firstLineIndent' : 'hangingIndent';
  return entries.every(([node]) => !!(node as Indentable)[key]);
};

/** Toggle "indent first line only" or "hanging indent" (outdent first line). */
export const toggleFirstLine = (editor: Editor, mode: FirstLineMode, force?: boolean): void => {
  const entries = textBlockEntries(editor);
  const on = force ?? !isFirstLineMode(editor, mode);
  const key = mode === 'firstLine' ? 'firstLineIndent' : 'hangingIndent';
  const other = mode === 'firstLine' ? 'hangingIndent' : 'firstLineIndent';
  Editor.withoutNormalizing(editor, () => {
    for (const [node, path] of entries) {
      if (node.type === 'list-item' || node.type === 'check-list-item') continue;
      if (on) {
        Transforms.setNodes(editor, { [key]: true } as Partial<CustomElement>, { at: path });
        Transforms.unsetNodes(editor, other, { at: path });
      } else {
        Transforms.unsetNodes(editor, key, { at: path });
      }
    }
  });
};

// --- Lists ------------------------------------------------------------------

export const closestListItem = (editor: Editor): NodeEntry<ListItemElement> | null =>
  closest(editor, 'list-item') as NodeEntry<ListItemElement> | null;

const hasOnlyInlines = (editor: Editor, node: CustomElement): boolean =>
  node.children.every(child => Text.isText(child) || Editor.isInline(editor, child as CustomElement));

/** Make a list item hold blocks (so a nested list can live inside it). */
const ensureBlockChildren = (editor: Editor, path: Path): void => {
  const node = Node.get(editor, path) as CustomElement;
  if (!hasOnlyInlines(editor, node)) return;
  const kids = node.children.map((_, i) => [...path, i]);
  if (kids.length === 0) return;
  Transforms.wrapNodes(editor, { type: 'paragraph', children: [] } as unknown as CustomElement, {
    at: { anchor: Editor.start(editor, path), focus: Editor.end(editor, path) },
    match: (n, p) => p.length === path.length + 1 && Path.isAncestor(path, p),
    split: false,
  });
};

/** Tab in a list: make this item a sub-item of the one above it. */
export const nestListItem = (editor: Editor): boolean => {
  const entry = closestListItem(editor);
  if (!entry) return false;
  const [, itemPath] = entry;
  const index = itemPath[itemPath.length - 1];
  if (index === 0) return true; // nothing above to nest under; swallow the Tab
  const listPath = Path.parent(itemPath);
  const list = Node.get(editor, listPath) as CustomElement;
  const prevPath = Path.previous(itemPath);

  Editor.withoutNormalizing(editor, () => {
    ensureBlockChildren(editor, prevPath);
    const prev = Node.get(editor, prevPath) as CustomElement;
    const last = prev.children[prev.children.length - 1] as CustomElement;
    if (isEl(last) && LIST_TYPES.includes(last.type)) {
      Transforms.moveNodes(editor, {
        at: itemPath,
        to: [...prevPath, prev.children.length - 1, last.children.length],
      });
    } else {
      Transforms.wrapNodes(editor, { type: list.type, children: [] } as unknown as CustomElement, { at: itemPath });
      Transforms.moveNodes(editor, { at: itemPath, to: [...prevPath, prev.children.length] });
    }
  });
  return true;
};

/** Shift+Tab in a list: move up one level, or leave the list at the top level. */
export const liftListItem = (editor: Editor): boolean => {
  const entry = closestListItem(editor);
  if (!entry) return false;
  const [, itemPath] = entry;
  const listPath = Path.parent(itemPath);
  const list = Node.get(editor, listPath) as CustomElement;
  const parentPath = listPath.length > 0 ? Path.parent(listPath) : null;
  const parent = parentPath && parentPath.length > 0 ? (Node.get(editor, parentPath) as CustomElement) : null;
  const index = itemPath[itemPath.length - 1];
  const following = list.children.length - index - 1;

  Editor.withoutNormalizing(editor, () => {
    if (parent && parent.type === 'list-item' && parentPath) {
      // Nested: the items after this one become its own sub-items, keeping order.
      if (following > 0) {
        ensureBlockChildren(editor, itemPath);
        const item = Node.get(editor, itemPath) as CustomElement;
        const subPath = [...itemPath, item.children.length];
        Transforms.insertNodes(
          editor,
          { type: list.type, children: [{ type: 'list-item', children: [{ text: '' }] }] } as unknown as CustomElement,
          { at: subPath }
        );
        for (let k = 0; k < following; k++) {
          Transforms.moveNodes(editor, { at: [...listPath, index + 1], to: [...subPath, k + 1] });
        }
        Transforms.removeNodes(editor, { at: [...subPath, 0] });
      }
      Transforms.moveNodes(editor, { at: itemPath, to: Path.next(parentPath) });
      const oldList = Node.get(editor, listPath) as CustomElement;
      if (oldList.children.length === 0) Transforms.removeNodes(editor, { at: listPath });
      return;
    }

    // Top level: turn the item back into normal paragraph(s).
    Transforms.unwrapNodes(editor, {
      at: itemPath,
      match: (n, p) => isEl(n) && LIST_TYPES.includes(n.type) && Path.equals(p, listPath),
      split: true,
    });
    const lifted = closestListItem(editor);
    if (!lifted) return;
    const [liftedNode, liftedPath] = lifted;
    if (hasOnlyInlines(editor, liftedNode)) {
      Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: liftedPath });
    } else {
      Transforms.unwrapNodes(editor, { at: liftedPath });
    }
  });
  return true;
};

// --- Tables -------------------------------------------------------------------

/** Tab / Shift+Tab inside a table: move to the next / previous cell. */
export const moveToAdjacentCell = (editor: Editor, backwards: boolean): boolean => {
  const table = closest(editor, 'table');
  const cell = closest(editor, 'table-cell');
  if (!table || !cell) return false;
  const [tableNode, tablePath] = table;
  const cells: Path[] = [];
  tableNode.children.forEach((row, r) =>
    (row as CustomElement).children.forEach((_c, c) => cells.push([...tablePath, r, c]))
  );
  const index = cells.findIndex(p => Path.equals(p, cell[1]));
  if (index === -1) return false;

  let target: Path | undefined = cells[index + (backwards ? -1 : 1)];
  if (!target && !backwards) {
    // Tab in the last cell adds a row, like Word.
    insertRow(editor, 'below');
    const rowPath = [...tablePath, tableNode.children.length];
    target = [...rowPath, 0];
  }
  if (!target) return true;
  const node = Node.get(editor, target) as TableCellElement;
  const range = Editor.range(editor, target);
  if (Node.string(node) === '') Transforms.select(editor, Editor.start(editor, target));
  else Transforms.select(editor, range);
  return true;
};

// --- Lists (safe toggle) -------------------------------------------------------

/**
 * Turn the selected paragraphs into a bulleted/numbered list, or back.
 * Returns false (and changes nothing) inside a table, where a list would
 * replace the cell itself.
 */
export const toggleList = (editor: Editor, type: 'bulleted-list' | 'numbered-list'): boolean => {
  if (!editor.selection || closest(editor, 'table-cell')) return false;
  const entries = textBlockEntries(editor);
  if (entries.length === 0) return false;
  const inThisList = entries.every(([, path]) => {
    const list = Editor.above<CustomElement>(editor, { at: path, match: n => isEl(n) && LIST_TYPES.includes(n.type) });
    return !!list && list[0].type === type;
  });
  Editor.withoutNormalizing(editor, () => {
    // Leave any list first (also switches bullets <-> numbers).
    Transforms.unwrapNodes(editor, { match: n => isEl(n) && LIST_TYPES.includes(n.type), split: true });
    for (const [, path] of textBlockEntries(editor)) {
      const node = Node.get(editor, path) as CustomElement;
      if (inThisList) {
        if (node.type === 'list-item') Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: path });
      } else {
        Transforms.setNodes(editor, { type: 'list-item' } as Partial<CustomElement>, { at: path });
        Transforms.unsetNodes(editor, ['checked', 'id', 'firstLineIndent', 'hangingIndent', 'indent'], { at: path });
      }
    }
    if (!inThisList) {
      Transforms.wrapNodes(editor, { type, children: [] } as unknown as CustomElement, {
        match: n => isEl(n) && n.type === 'list-item',
      });
    }
  });
  return true;
};

// --- Checklists ---------------------------------------------------------------

export const toggleChecklist = (editor: Editor): void => {
  const entries = textBlockEntries(editor);
  const allChecklist = entries.length > 0 && entries.every(([n]) => n.type === 'check-list-item');
  Editor.withoutNormalizing(editor, () => {
    if (!allChecklist) {
      // Leave lists first so items become standalone to-do lines.
      Transforms.unwrapNodes(editor, { match: n => isEl(n) && LIST_TYPES.includes(n.type), split: true });
    }
    for (const [node, path] of textBlockEntries(editor)) {
      if (allChecklist) {
        Transforms.setNodes(editor, { type: 'paragraph' } as Partial<CustomElement>, { at: path });
        Transforms.unsetNodes(editor, 'checked', { at: path });
      } else if (node.type !== 'check-list-item') {
        Transforms.setNodes(editor, { type: 'check-list-item', checked: false } as Partial<CustomElement>, { at: path });
        Transforms.unsetNodes(editor, ['id', 'firstLineIndent', 'hangingIndent'], { at: path });
      }
    }
  });
};

export const setChecked = (editor: Editor, path: Path, checked: boolean): void => {
  Transforms.setNodes(editor, { checked } as Partial<CheckListItemElement>, { at: path });
};

// --- Paragraph styles -----------------------------------------------------------

export type ParagraphStyle = 'paragraph' | 'heading-one' | 'heading-two' | 'heading-three' | 'block-quote';

export const PARAGRAPH_STYLES: { value: ParagraphStyle; label: string; shortcut?: string }[] = [
  { value: 'paragraph', label: 'Normal text', shortcut: 'Ctrl+Alt+0' },
  { value: 'heading-one', label: 'Heading 1', shortcut: 'Ctrl+Alt+1' },
  { value: 'heading-two', label: 'Heading 2', shortcut: 'Ctrl+Alt+2' },
  { value: 'heading-three', label: 'Heading 3', shortcut: 'Ctrl+Alt+3' },
  { value: 'block-quote', label: 'Quote' },
];

export const currentParagraphStyle = (editor: Editor): ParagraphStyle | 'mixed' | null => {
  const entries = textBlockEntries(editor);
  if (entries.length === 0) return null;
  const types = new Set(entries.map(([n]) => n.type));
  if (types.size > 1) return 'mixed';
  const [type] = Array.from(types);
  return PARAGRAPH_STYLES.some(s => s.value === type) ? (type as ParagraphStyle) : null;
};

export const setParagraphStyle = (editor: Editor, style: ParagraphStyle): void => {
  if (!editor.selection) return;
  Editor.withoutNormalizing(editor, () => {
    if (style !== 'paragraph') {
      // Headings and quotes cannot live inside lists.
      Transforms.unwrapNodes(editor, { match: n => isEl(n) && LIST_TYPES.includes(n.type), split: true });
    }
    for (const [node, path] of textBlockEntries(editor)) {
      if (node.type === style) continue;
      if (node.type === 'list-item' && style === 'paragraph') continue;
      Transforms.setNodes(editor, { type: style } as Partial<CustomElement>, { at: path });
      if (node.type === 'check-list-item') Transforms.unsetNodes(editor, 'checked', { at: path });
      if (!style.startsWith('heading')) Transforms.unsetNodes(editor, 'id', { at: path });
    }
  });
};

// --- Inserts --------------------------------------------------------------------

const emptyParagraph = (): CustomElement => ({ type: 'paragraph', children: [{ text: '' }] });

/** Is there a line the caret can type on at `path`? (not missing, a table, or a void) */
const isTypableAt = (editor: Editor, path: Path): boolean => {
  if (!Node.has(editor, path)) return false;
  const node = Node.get(editor, path);
  return isEl(node) && node.type !== 'table' && !editor.isVoid(node);
};

/**
 * Block content can't go inside a table cell that holds plain text; inserts
 * made from inside a table land on the line right after the table instead.
 */
const blockInsertLocation = (editor: Editor): Path | null => {
  const table = closest(editor, 'table');
  return table ? Path.next(table[1]) : null;
};

/** Insert a block void at the caret and leave the caret on the line after it. */
const insertBlockVoid = (editor: Editor, node: CustomElement): void => {
  if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
  Editor.withoutNormalizing(editor, () => {
    const afterTable = blockInsertLocation(editor);
    if (afterTable) Transforms.insertNodes(editor, node, { at: afterTable, select: true });
    else Transforms.insertNodes(editor, node);
    const voidEntry = Editor.above(editor, { match: n => isEl(n) && n.type === node.type });
    const voidPath = voidEntry?.[1] ?? afterTable;
    if (!voidPath) return;
    const nextPath = Path.next(voidPath);
    if (!isTypableAt(editor, nextPath)) Transforms.insertNodes(editor, emptyParagraph(), { at: nextPath });
    Transforms.select(editor, Editor.start(editor, nextPath));
  });
};

export const insertPageBreak = (editor: Editor): void =>
  insertBlockVoid(editor, { type: 'page-break', children: [{ text: '' }] });

export const insertHorizontalRule = (editor: Editor): void =>
  insertBlockVoid(editor, { type: 'horizontal-rule', children: [{ text: '' }] });

export const insertImage = (editor: Editor, url: string): void =>
  insertBlockVoid(editor, { type: 'image', url, children: [{ text: '' }] });

export const insertTable = (editor: Editor, rows = 2, cols = 2): void => {
  const table: CustomElement = {
    type: 'table',
    children: Array.from({ length: rows }, () => ({
      type: 'table-row' as const,
      children: Array.from({ length: cols }, () => ({ type: 'table-cell' as const, children: [{ text: '' }] })),
    })),
  };
  if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
  Editor.withoutNormalizing(editor, () => {
    const afterTable = blockInsertLocation(editor);
    if (afterTable) Transforms.insertNodes(editor, table, { at: afterTable, select: true });
    else Transforms.insertNodes(editor, table);
    const tableEntry = Editor.above(editor, { match: n => isEl(n) && n.type === 'table' });
    if (!tableEntry) return;
    const after = Path.next(tableEntry[1]);
    if (!isTypableAt(editor, after)) Transforms.insertNodes(editor, emptyParagraph(), { at: after });
    Transforms.select(editor, Editor.start(editor, [...tableEntry[1], 0, 0]));
  });
};

/** The live TOC block; entries are derived from headings at render time. */
export const insertToc = (editor: Editor): void =>
  insertBlockVoid(editor, { type: 'table-of-contents', children: [{ text: '' }] });

export const insertIcon = (editor: Editor, iconName: string): void => {
  Transforms.insertNodes(editor, { type: 'icon', icon: iconName, children: [{ text: '' }] });
};

/**
 * Footnotes drop a superscript marker at the caret and append matching content
 * to a footnote section at the bottom of the document. The container is always
 * created WITH its first content child in a single insert — an element with an
 * empty `children: []` array is invalid and used to crash Slate's normalizer.
 */
export const insertFootnote = (editor: Editor): void => {
  try {
    if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
    const footnotes = Array.from(Editor.nodes(editor, { at: [], match: n => isEl(n) && n.type === 'footnote' }));
    const footnoteNumber = footnotes.length + 1;
    Editor.withoutNormalizing(editor, () => {
      Transforms.insertNodes(editor, { type: 'footnote', number: footnoteNumber, children: [{ text: '' }] });
      const footnoteContent: CustomElement = {
        type: 'footnote-content',
        number: footnoteNumber,
        children: [{ text: ' ' }],
      };
      const [container] = Editor.nodes(editor, { at: [], match: n => isEl(n) && n.type === 'footnote-container' });
      if (!container) {
        Transforms.insertNodes(
          editor,
          { type: 'footnote-container', children: [footnoteContent] } as CustomElement,
          { at: [editor.children.length] }
        );
      } else {
        const [containerNode, containerPath] = container;
        Transforms.insertNodes(editor, footnoteContent, {
          at: [...containerPath, (containerNode as CustomElement).children.length],
        });
      }
    });
  } catch (err) {
    console.error('Failed to insert footnote', err);
  }
};

// --- Misc -------------------------------------------------------------------------

export const isBlockEmpty = (editor: Editor, path: Path): boolean => {
  const node = Node.get(editor, path) as CustomElement;
  return blockText(editor, path) === '' && !node.children.some(c => isEl(c) && editor.isVoid(c as CustomElement));
};

/** Run edits as their own undo step (so Undo reverts just an auto-format). */
export const asNewUndoStep = (editor: Editor, fn: () => void): void => {
  const h = HistoryEditor as unknown as { withNewBatch?: (e: Editor, f: () => void) => void };
  if (HistoryEditor.isHistoryEditor(editor) && typeof h.withNewBatch === 'function') h.withNewBatch(editor, fn);
  else fn();
};
