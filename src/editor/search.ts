import { BaseRange, Editor, Element as SlateElement, Node, NodeEntry, Path, Point, Range, Text, Transforms } from 'slate';
import { asNewUndoStep } from './commands';

/**
 * Find & replace. Matches are found per text block (so a word split across
 * bold/plain runs or a link is still found) and mapped back to Slate points.
 */

export interface SearchOptions {
  matchCase: boolean;
  wholeWord: boolean;
}

/** Decoration flags the Leaf renderer understands. */
export interface FindDecoration extends BaseRange {
  findMatch: true;
  findCurrent?: boolean;
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** Blocks whose children are text/inlines (paragraphs, headings, cells with text, list items…). */
const inlineBlocks = (editor: Editor): NodeEntry<SlateElement>[] =>
  Array.from(
    Editor.nodes(editor, {
      at: [],
      match: n => SlateElement.isElement(n) && !editor.isInline(n) && !editor.isVoid(n) && Editor.hasInlines(editor, n),
    })
  ) as NodeEntry<SlateElement>[];

/** Map a character offset in a block's string to a point in one of its text leaves. */
const pointAtOffset = (texts: { path: Path; start: number; length: number }[], offset: number, preferNext: boolean): Point | null => {
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    const end = t.start + t.length;
    if (offset < end || (offset === end && (!preferNext || i === texts.length - 1))) {
      return { path: t.path, offset: offset - t.start };
    }
  }
  return null;
};

export const findMatches = (editor: Editor, query: string, opts: SearchOptions): Range[] => {
  if (!query) return [];
  const needle = opts.matchCase ? query : query.toLowerCase();
  const results: Range[] = [];

  for (const [block, blockPath] of inlineBlocks(editor)) {
    const texts: { path: Path; start: number; length: number }[] = [];
    let full = '';
    for (const [node, path] of Node.texts(block)) {
      texts.push({ path: blockPath.concat(path), start: full.length, length: node.text.length });
      full += node.text;
    }
    if (full.length < needle.length) continue;
    const hay = opts.matchCase ? full : full.toLowerCase();

    let from = 0;
    while (from <= hay.length - needle.length) {
      const index = hay.indexOf(needle, from);
      if (index === -1) break;
      const end = index + needle.length;
      const okWord =
        !opts.wholeWord ||
        ((index === 0 || !WORD_CHAR.test(full[index - 1])) && (end === full.length || !WORD_CHAR.test(full[end])));
      if (okWord) {
        const anchor = pointAtOffset(texts, index, true);
        const focus = pointAtOffset(texts, end, false);
        if (anchor && focus) results.push({ anchor, focus });
      }
      from = index + Math.max(1, needle.length);
    }
  }
  return results;
};

/** Index of the first match at or after the caret (wrapping to 0). */
export const matchIndexFromSelection = (editor: Editor, matches: Range[]): number => {
  if (matches.length === 0) return -1;
  const sel = editor.selection;
  if (!sel) return 0;
  const start = Range.start(sel);
  const i = matches.findIndex(m => !Point.isBefore(Range.start(m), start));
  return i === -1 ? 0 : i;
};

/** Build a fast decorate() for the given matches. */
export const buildDecorate = (
  matches: Range[],
  current: number
): ((entry: NodeEntry) => FindDecoration[]) => {
  if (matches.length === 0) return () => [];
  const byText = new Map<string, FindDecoration[]>();
  matches.forEach((match, i) => {
    const [start, end] = Range.edges(match);
    // A match can span several text leaves; split it per leaf.
    const add = (path: Path, anchorOffset: number, focusOffset: number) => {
      const key = path.join(',');
      const list = byText.get(key) ?? [];
      list.push({
        anchor: { path, offset: anchorOffset },
        focus: { path, offset: focusOffset },
        findMatch: true,
        ...(i === current ? { findCurrent: true } : {}),
      });
      byText.set(key, list);
    };
    if (Path.equals(start.path, end.path)) {
      add(start.path, start.offset, end.offset);
    } else {
      // Leaves between start and end belong wholly to the match; the editor is
      // consulted lazily in decorate via the stored sentinel offsets.
      add(start.path, start.offset, Number.MAX_SAFE_INTEGER);
      add(end.path, 0, end.offset);
      byText.set(`span:${i}`, [{ anchor: start, focus: end, findMatch: true, ...(i === current ? { findCurrent: true } : {}) }]);
    }
  });
  const spans = Array.from(byText.entries()).filter(([k]) => k.startsWith('span:')).map(([, v]) => v[0]);

  return ([node, path]: NodeEntry) => {
    if (!Text.isText(node)) return [];
    const own = (byText.get(path.join(',')) ?? []).map(d =>
      d.focus.offset === Number.MAX_SAFE_INTEGER ? { ...d, focus: { path, offset: node.text.length } } : d
    );
    // Middle leaves of multi-leaf matches.
    for (const span of spans) {
      const [s, e] = Range.edges(span);
      if (Path.isAfter(path, s.path) && Path.isBefore(path, e.path)) {
        own.push({ ...span, anchor: { path, offset: 0 }, focus: { path, offset: node.text.length } });
      }
    }
    return own;
  };
};

/** Replace one match; returns false if the range is stale. */
export const replaceMatch = (editor: Editor, match: Range, replacement: string): boolean => {
  try {
    Transforms.select(editor, match);
    if (replacement) Transforms.insertText(editor, replacement, { at: match });
    else Transforms.delete(editor, { at: match });
    return true;
  } catch {
    return false;
  }
};

/** Replace every match as ONE undo step. Returns the number replaced. */
export const replaceAll = (editor: Editor, query: string, replacement: string, opts: SearchOptions): number => {
  const matches = findMatches(editor, query, opts);
  if (matches.length === 0) return 0;
  asNewUndoStep(editor, () => {
    Editor.withoutNormalizing(editor, () => {
      // Back to front so earlier ranges stay valid.
      for (let i = matches.length - 1; i >= 0; i--) {
        const m = matches[i];
        if (replacement) Transforms.insertText(editor, replacement, { at: m });
        else Transforms.delete(editor, { at: m });
      }
    });
  });
  return matches.length;
};
