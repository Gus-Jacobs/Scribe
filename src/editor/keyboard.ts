import type React from 'react';
import { Editor, Range, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';
import {
  changeIndent,
  closest,
  closestListItem,
  insertPageBreak,
  isCaretAtBlockStart,
  isFirstLineMode,
  liftListItem,
  moveToAdjacentCell,
  nestListItem,
  textBlockEntries,
  toggleFirstLine,
} from './commands';

/**
 * Keys the editor handles itself (everything else is a global shortcut).
 *
 * Tab, like Word:
 *  - in a table: next cell (Shift: previous); Tab in the last cell adds a row
 *  - in a list: make the item a sub-item (Shift: move it back out)
 *  - several paragraphs selected: indent them all (Shift: outdent)
 *  - at the start of a paragraph: indent the first line; again: indent the
 *    whole paragraph (Shift+Tab undoes those in reverse)
 *  - anywhere else: type a tab character
 */
export const handleTab = (editor: Editor, shift: boolean): void => {
  const { selection } = editor;
  if (!selection) return;

  if (closest(editor, 'table-cell')) {
    moveToAdjacentCell(editor, shift);
    return;
  }

  if (closestListItem(editor)) {
    if (shift) liftListItem(editor);
    else nestListItem(editor);
    return;
  }

  const blocks = textBlockEntries(editor);
  if (!Range.isCollapsed(selection) && blocks.length > 1) {
    changeIndent(editor, shift ? -1 : 1);
    return;
  }

  const [block] = blocks;
  const isChecklist = block?.[0].type === 'check-list-item';

  if (shift) {
    if (isFirstLineMode(editor, 'firstLine')) toggleFirstLine(editor, 'firstLine', false);
    else if (isFirstLineMode(editor, 'hanging')) toggleFirstLine(editor, 'hanging', false);
    else changeIndent(editor, -1);
    return;
  }

  if (isChecklist) {
    changeIndent(editor, 1);
    return;
  }

  if (isCaretAtBlockStart(editor)) {
    if (!isFirstLineMode(editor, 'firstLine')) toggleFirstLine(editor, 'firstLine', true);
    else changeIndent(editor, 1);
    return;
  }

  if (!Range.isCollapsed(selection)) Transforms.delete(editor);
  editor.insertText('\t');
};

/**
 * Slate learns about caret moves a moment after they happen (it throttles
 * selectionchange). Commands that depend on exactly where the caret is
 * (Tab, the format painter) read it from the page first.
 */
export const syncSelectionFromDom = (editor: Editor): void => {
  try {
    const domSelection = window.getSelection();
    if (!domSelection || domSelection.rangeCount === 0) return;
    if (!ReactEditor.hasDOMNode(editor, domSelection.anchorNode as globalThis.Node, { editable: true })) return;
    const range = ReactEditor.toSlateRange(editor, domSelection, { exactMatch: false, suppressThrow: true });
    if (range && (!editor.selection || !Range.equals(range, editor.selection))) Transforms.select(editor, range);
  } catch {
    /* keep Slate's own selection */
  }
};

export const handleEditorKeyDown = (editor: Editor, event: React.KeyboardEvent): void => {
  if (event.nativeEvent.isComposing) return;

  if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    syncSelectionFromDom(editor);
    handleTab(editor, event.shiftKey);
    return;
  }

  if (event.key === 'Enter') {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      insertPageBreak(editor);
      return;
    }
    if (event.shiftKey && !mod) {
      // Line break inside the same paragraph.
      event.preventDefault();
      editor.insertText('\n');
      return;
    }
  }
};
