import { Editor, Range, Text, Transforms } from 'slate';
import { CustomElement, CustomText } from '../CustomTypes';
import { asNewUndoStep, currentTextBlock, textBlockEntries } from './commands';

/**
 * Format painter: copy the look of the text at the caret (font, size,
 * colors, bold…, plus paragraph alignment/spacing/indent) and paint it
 * onto the next selection.
 */

export type CopiedMarks = Omit<CustomText, 'text'>;

export interface CopiedFormat {
  marks: CopiedMarks;
  block: Partial<Pick<CustomElement & Record<string, unknown>, string>>;
}

const MARK_KEYS: (keyof CopiedMarks)[] = [
  'bold', 'italic', 'underline', 'strikethrough', 'code', 'fontFamily', 'fontSize',
  'color', 'backgroundColor', 'superscript', 'subscript',
];
const BLOCK_KEYS = ['align', 'lineHeight', 'indent', 'firstLineIndent', 'hangingIndent'] as const;

export const copyFormat = (editor: Editor): CopiedFormat | null => {
  if (!editor.selection) return null;
  const marks = (Editor.marks(editor) ?? {}) as Record<string, unknown>;
  const copied: Record<string, unknown> = {};
  for (const key of MARK_KEYS) if (marks[key] !== undefined) copied[key] = marks[key];

  const block: Record<string, unknown> = {};
  const entry = currentTextBlock(editor);
  if (entry) {
    const node = entry[0] as unknown as Record<string, unknown>;
    for (const key of BLOCK_KEYS) if (node[key] !== undefined) block[key] = node[key];
  }
  return { marks: copied as CopiedMarks, block };
};

/** Apply a copied format to the current (expanded) selection. */
export const pasteFormat = (editor: Editor, format: CopiedFormat): boolean => {
  const { selection } = editor;
  if (!selection || Range.isCollapsed(selection)) return false;
  asNewUndoStep(editor, () => {
    Editor.withoutNormalizing(editor, () => {
      // Replace character formatting entirely, like Word's painter.
      Transforms.unsetNodes(editor, MARK_KEYS as string[], { match: Text.isText, split: true });
      if (Object.keys(format.marks).length > 0) {
        Transforms.setNodes(editor, format.marks as Partial<CustomText>, { match: Text.isText, split: true });
      }
      for (const [, path] of textBlockEntries(editor)) {
        Transforms.unsetNodes(editor, BLOCK_KEYS as unknown as string[], { at: path });
        if (Object.keys(format.block).length > 0) {
          Transforms.setNodes(editor, format.block as Partial<CustomElement>, { at: path });
        }
      }
    });
  });
  return true;
};
