import React, { useMemo } from 'react';
import { Editor, Element as SlateElement, Node, Path, Transforms } from 'slate';
import { ReactEditor, useSlateStatic } from 'slate-react';
import { X } from 'lucide-react';
import { CustomElement } from '../CustomTypes';

interface OutlineEntry {
  path: Path;
  level: number;
  text: string;
}

const LEVEL: Record<string, number> = { 'heading-one': 0, 'heading-two': 1, 'heading-three': 2 };

/** A clickable list of the document's headings. */
const OutlineSidebar = ({
  revision,
  selectionBlock,
  onClose,
  className,
  style,
}: {
  revision: number;
  /** Index of the top-level block holding the caret (to highlight the current section). */
  selectionBlock: number;
  onClose: () => void;
  className: string;
  style?: React.CSSProperties;
}) => {
  const editor = useSlateStatic();

  const entries = useMemo<OutlineEntry[]>(() => {
    const list: OutlineEntry[] = [];
    editor.children.forEach((node, i) => {
      if (SlateElement.isElement(node) && (node as CustomElement).type in LEVEL) {
        const text = Node.string(node).trim();
        if (text) list.push({ path: [i], level: LEVEL[(node as CustomElement).type], text });
      }
    });
    return list;
  }, [editor, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  let currentIndex = -1;
  entries.forEach((e, i) => {
    if (e.path[0] <= selectionBlock) currentIndex = i;
  });

  const jump = (entry: OutlineEntry) => {
    try {
      const node = Node.get(editor, entry.path);
      ReactEditor.toDOMNode(editor, node).scrollIntoView({ behavior: 'smooth', block: 'start' });
      Transforms.select(editor, Editor.start(editor, entry.path));
      ReactEditor.focus(editor);
    } catch {
      /* the document changed */
    }
  };

  return (
    <aside
      className={`print:hidden w-64 shrink-0 border-r border-black/10 dark:border-white/10 flex flex-col ${className}`}
      style={style}
      aria-label="Document outline"
      data-tour="outline"
    >
      <div className="flex items-center justify-between px-4 h-10 border-b border-black/10 dark:border-white/10">
        <span className="text-xs font-semibold uppercase tracking-wider opacity-70">Outline</span>
        <button className="w-7 h-7 rounded flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10" onClick={onClose} title="Close outline">
          <X className="w-4 h-4" />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto py-2">
        {entries.length === 0 ? (
          <p className="px-4 py-2 text-sm opacity-60 leading-relaxed">
            Headings you add appear here. Choose <b>Heading 1</b>, <b>2</b> or <b>3</b> from the style box on the Home tab, or type{' '}
            <code className="px-1 rounded bg-black/5 dark:bg-white/10">#</code> and a space at the start of a line.
          </p>
        ) : (
          entries.map((entry, i) => (
            <button
              key={`${entry.path[0]}-${i}`}
              onClick={() => jump(entry)}
              title={entry.text}
              className={`block w-full text-left text-sm py-1 pr-3 truncate border-l-2 ${
                i === currentIndex
                  ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                  : 'border-transparent hover:bg-black/5 dark:hover:bg-white/10'
              } ${entry.level === 0 ? 'font-semibold' : ''}`}
              style={{ paddingLeft: 14 + entry.level * 14 }}
            >
              {entry.text}
            </button>
          ))
        )}
      </nav>
    </aside>
  );
};

export default OutlineSidebar;
