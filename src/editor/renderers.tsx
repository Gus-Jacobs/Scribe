import React, { createContext, useContext } from 'react';
import { Editor, Element as SlateElement, Node, Transforms } from 'slate';
import { ReactEditor, RenderElementProps, RenderLeafProps, useFocused, useSelected, useSlate, useSlateStatic } from 'slate-react';
import { Resizable } from 're-resizable';
import { List } from 'lucide-react';
import { CustomElement, CustomText, TableCellElement } from '../CustomTypes';
import { iconList } from '../icons';
import { renderIconValue } from '../ui/Icon';
import { INDENT_STEP_IN } from '../shared/document';
import { setChecked } from './commands';

/** View state the renderers need (page view on/off and zoom). */
export interface ViewState {
  pageView: boolean;
  zoom: number;
  /** Called when a link is Ctrl+clicked. */
  openLink: (url: string) => void;
}
export const ViewContext = createContext<ViewState>({ pageView: false, zoom: 1, openLink: () => undefined });

// True for light fills, so shaded cells get dark, readable text in any theme.
export const isLightColor = (color?: string): boolean => {
  if (!color) return false;
  let r: number, g: number, b: number;
  const hex = color.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    r = parseInt(hex.slice(0, 2), 16); g = parseInt(hex.slice(2, 4), 16); b = parseInt(hex.slice(4, 6), 16);
  } else if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    r = parseInt(hex[0] + hex[0], 16); g = parseInt(hex[1] + hex[1], 16); b = parseInt(hex[2] + hex[2], 16);
  } else {
    const m = color.match(/\d+/g);
    if (!m || m.length < 3) return false;
    [r, g, b] = m.map(Number);
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
};

// --- Leaves ---------------------------------------------------------------------

type DecoratedText = CustomText & { findMatch?: boolean; findCurrent?: boolean };

const Leaf = ({ attributes, children, leaf: rawLeaf }: RenderLeafProps) => {
  const leaf = rawLeaf as DecoratedText;
  const style: React.CSSProperties = {};
  if (leaf.bold) style.fontWeight = 'bold';
  if (leaf.italic) style.fontStyle = 'italic';
  const decorations: string[] = [];
  if (leaf.underline) decorations.push('underline');
  if (leaf.strikethrough) decorations.push('line-through');
  if (decorations.length) style.textDecoration = decorations.join(' ');
  if (leaf.fontFamily) style.fontFamily = leaf.fontFamily;
  // Points, like the size box and Word.
  if (leaf.fontSize) style.fontSize = `${leaf.fontSize}pt`;
  if (leaf.color) style.color = leaf.color;
  if (leaf.backgroundColor) style.backgroundColor = leaf.backgroundColor;
  if (leaf.superscript) { style.verticalAlign = 'super'; style.fontSize = style.fontSize ?? '0.75em'; }
  if (leaf.subscript) { style.verticalAlign = 'sub'; style.fontSize = style.fontSize ?? '0.75em'; }

  let className = '';
  if (leaf.findMatch) className = leaf.findCurrent ? 'scribe-find-current' : 'scribe-find-match';

  if (leaf.code) {
    return <code {...attributes} style={style} className={`scribe-code ${className}`}>{children}</code>;
  }
  if (leaf.link) {
    return <a href={leaf.link} {...attributes} style={style} className={`text-blue-600 dark:text-blue-400 underline ${className}`}>{children}</a>;
  }
  return <span {...attributes} style={style} className={className || undefined}>{children}</span>;
};

// --- Blocks -----------------------------------------------------------------------

type Indentable = { align?: string; lineHeight?: number; indent?: number; firstLineIndent?: boolean; hangingIndent?: boolean };

/** Alignment, spacing and the three kinds of indent, all in 0.5in steps like Word. */
const blockStyle = (element: Indentable): React.CSSProperties => {
  const style: React.CSSProperties = {};
  if (element.align) style.textAlign = element.align as React.CSSProperties['textAlign'];
  if (element.lineHeight) style.lineHeight = element.lineHeight;
  if (element.indent) style.marginLeft = `${element.indent * INDENT_STEP_IN}in`;
  if (element.hangingIndent) {
    style.paddingLeft = `${INDENT_STEP_IN}in`;
    style.textIndent = `-${INDENT_STEP_IN}in`;
  } else if (element.firstLineIndent) {
    style.textIndent = `${INDENT_STEP_IN}in`;
  }
  return style;
};

const TableOfContentsBlock = ({ attributes, children }: RenderElementProps) => {
  const editor = useSlate();
  const headings = editor.children.filter(
    (n): n is CustomElement => SlateElement.isElement(n) && n.type.startsWith('heading') && Node.string(n).trim() !== ''
  );
  const scrollToHeading = (heading: CustomElement) => {
    try {
      ReactEditor.toDOMNode(editor, heading).scrollIntoView({ behavior: 'smooth', block: 'center' });
      Transforms.select(editor, Editor.start(editor, ReactEditor.findPath(editor, heading)));
    } catch {
      /* heading not rendered */
    }
  };
  return (
    <div {...attributes} data-pg="atomic" className="scribe-toc">
      <div
        contentEditable={false}
        title="Built from your Heading 1–3 lines. Edit the headings to change it."
        className="p-4 mb-2 bg-gray-100 dark:bg-gray-700/60 rounded-lg border border-gray-200 dark:border-gray-600 select-none"
      >
        <div className="flex items-center text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
          <List size={14} className="mr-2" /> Table of Contents
        </div>
        <p className="text-[11px] italic text-gray-400 mb-2">Updates automatically from your headings</p>
        {headings.length === 0 ? (
          <p className="text-sm italic text-gray-400">Add headings (Heading 1–3) and they will appear here.</p>
        ) : (
          headings.map((heading, i) => {
            const level = heading.type === 'heading-one' ? 0 : heading.type === 'heading-two' ? 1 : 2;
            return (
              <button
                key={(heading as { id?: string }).id ?? i}
                className="block w-full text-left text-sm py-0.5 text-gray-700 dark:text-gray-200 hover:text-blue-600 dark:hover:text-blue-400"
                style={{ paddingLeft: level * 16 }}
                onClick={() => scrollToHeading(heading)}
              >
                {Node.string(heading)}
              </button>
            );
          })
        )}
      </div>
      {children}
    </div>
  );
};

const ImageBlock = ({ attributes, children, element }: RenderElementProps) => {
  const editor = useSlateStatic();
  const selected = useSelected();
  const focused = useFocused();
  const { zoom } = useContext(ViewContext);
  const image = element as Extract<CustomElement, { type: 'image' }>;
  return (
    <div {...attributes} data-pg="atomic" className="scribe-image">
      <div contentEditable={false} className="flex justify-center">
        <Resizable
          scale={zoom}
          lockAspectRatio
          defaultSize={{ width: image.width ?? 'auto', height: image.height ?? 'auto' }}
          maxWidth="100%"
          onResizeStop={(_e, _dir, ref) => {
            try {
              const path = ReactEditor.findPath(editor, element);
              Transforms.setNodes(editor, { width: ref.style.width, height: ref.style.height } as Partial<CustomElement>, { at: path });
            } catch {
              /* image removed mid-resize */
            }
          }}
        >
          <img
            src={image.url}
            alt={image.alt ?? ''}
            draggable={false}
            style={{ width: '100%', height: '100%', boxShadow: selected && focused ? '0 0 0 3px #93c5fd' : 'none' }}
            className="block max-w-full"
          />
        </Resizable>
      </div>
      {children}
    </div>
  );
};

const CheckListItem = ({ attributes, children, element }: RenderElementProps) => {
  const editor = useSlateStatic();
  const item = element as Extract<CustomElement, { type: 'check-list-item' }>;
  return (
    <div {...attributes} data-pg="split" className="scribe-check" style={blockStyle(item)} data-checked={item.checked ? 'true' : 'false'}>
      <span contentEditable={false} className="scribe-check-box">
        <input
          type="checkbox"
          checked={!!item.checked}
          aria-label={item.checked ? 'Mark as not done' : 'Mark as done'}
          onChange={event => {
            try {
              setChecked(editor, ReactEditor.findPath(editor, element), event.target.checked);
            } catch {
              /* item removed */
            }
          }}
        />
      </span>
      <span className="scribe-check-text">{children}</span>
    </div>
  );
};

const LinkInline = ({ attributes, children, element }: RenderElementProps) => {
  const { openLink } = useContext(ViewContext);
  const link = element as Extract<CustomElement, { type: 'link' }>;
  return (
    <a
      {...attributes}
      href={link.url}
      title={`${link.url}\nCtrl+click to open`}
      className="text-blue-600 dark:text-blue-400 underline"
      onClick={event => {
        event.preventDefault();
        if (event.ctrlKey || event.metaKey) openLink(link.url);
      }}
    >
      {children}
    </a>
  );
};

const TableCell = ({ attributes, children, element }: RenderElementProps) => {
  const editor = useSlateStatic();
  const { zoom } = useContext(ViewContext);
  const cell = element as TableCellElement;
  const cellStyle: React.CSSProperties = {
    width: cell.width,
    backgroundColor: cell.backgroundColor,
    fontWeight: cell.header ? 600 : undefined,
    color: cell.backgroundColor ? (isLightColor(cell.backgroundColor) ? '#111827' : '#ffffff') : undefined,
  };
  return (
    <td
      {...attributes}
      colSpan={cell.colSpan}
      rowSpan={cell.rowSpan}
      style={cellStyle}
      className="border border-gray-300 dark:border-gray-600 p-2 relative break-words align-top"
    >
      <div
        contentEditable={false}
        title="Drag to resize the column"
        className="absolute right-0 top-0 bottom-0 w-[5px] cursor-col-resize select-none hover:bg-blue-400/50"
        onMouseDown={e => {
          e.preventDefault();
          let path: number[];
          try {
            path = ReactEditor.findPath(editor, element);
          } catch {
            return;
          }
          const startX = e.clientX;
          const cellEl = (e.target as HTMLElement).closest('td');
          const startWidth = cellEl ? cellEl.offsetWidth : 100;
          const move = (ev: MouseEvent) => {
            // The page is scaled by the zoom; convert screen pixels back to page pixels.
            const width = Math.max(32, Math.round(startWidth + (ev.clientX - startX) / zoom));
            try {
              Transforms.setNodes(editor, { width } as Partial<CustomElement>, { at: path });
            } catch {
              /* table changed */
            }
          };
          const up = () => {
            document.removeEventListener('mousemove', move);
            document.removeEventListener('mouseup', up);
          };
          document.addEventListener('mousemove', move);
          document.addEventListener('mouseup', up);
        }}
      />
      {children}
    </td>
  );
};

const PageBreak = ({ attributes, children }: RenderElementProps) => {
  const { pageView } = useContext(ViewContext);
  const selected = useSelected();
  if (pageView) {
    return (
      <div {...attributes} data-pg="break" className="scribe-pagebreak-paged">
        <div contentEditable={false} className={`scribe-pagebreak-label ${selected ? 'is-selected' : ''}`}>
          <span>Page break</span>
        </div>
        {children}
      </div>
    );
  }
  return (
    <div {...attributes} data-pg="break" className="scribe-pagebreak">
      <div contentEditable={false} className={`scribe-pagebreak-band ${selected ? 'is-selected' : ''}`}>
        <span>Page break</span>
      </div>
      {children}
    </div>
  );
};

const ElementView = (props: RenderElementProps) => {
  const { attributes, children } = props;
  const element = props.element as CustomElement;
  const style = blockStyle(element as Indentable);

  switch (element.type) {
    case 'link':
      return <LinkInline {...props} />;
    case 'image':
      return <ImageBlock {...props} />;
    case 'page-break':
      return <PageBreak {...props} />;
    case 'icon': {
      const all = [...iconList.shapes, ...iconList.symbols, ...iconList.emojis, ...iconList.media];
      const icon = all.find(i => i.name === element.icon);
      return (
        <span {...attributes}>
          <span contentEditable={false} style={{ display: 'inline-block', fontSize: '1.5em', verticalAlign: 'middle' }}>
            {icon ? renderIconValue(icon.icon) : null}
          </span>
          {children}
        </span>
      );
    }
    case 'horizontal-rule':
      return (
        <div {...attributes} data-pg="atomic" className="scribe-hr">
          <div contentEditable={false}>
            <hr className="border-gray-300 dark:border-gray-600" />
          </div>
          {children}
        </div>
      );
    case 'block-quote':
      return <blockquote {...attributes} data-pg="split" style={style} className="scribe-quote">{children}</blockquote>;
    case 'heading-one':
      return <h1 {...attributes} data-pg="atomic" id={element.id} style={style}>{children}</h1>;
    case 'heading-two':
      return <h2 {...attributes} data-pg="atomic" id={element.id} style={style}>{children}</h2>;
    case 'heading-three':
      return <h3 {...attributes} data-pg="atomic" id={element.id} style={style}>{children}</h3>;
    case 'list-item':
      return <li {...attributes} style={style}>{children}</li>;
    case 'numbered-list':
      return <ol {...attributes} data-pg="split" style={style}>{children}</ol>;
    case 'bulleted-list':
      return <ul {...attributes} data-pg="split" style={style}>{children}</ul>;
    case 'check-list-item':
      return <CheckListItem {...props} />;
    case 'footnote':
      return (
        <span
          {...attributes}
          contentEditable={false}
          className="text-blue-600 dark:text-blue-400 cursor-default mx-0.5"
          style={{ verticalAlign: 'super', fontSize: '0.75em' }}
          title="Footnote — the note text is at the end of the document"
        >
          [{element.number}]{children}
        </span>
      );
    case 'citation':
      return <span {...attributes} className="bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded text-[0.9em]">{children}</span>;
    case 'footnote-container':
      return <div {...attributes} data-pg="split" className="scribe-footnotes">{children}</div>;
    case 'footnote-content':
      return (
        <div {...attributes} className="scribe-footnote">
          <span contentEditable={false} className="scribe-footnote-number">{element.number}.</span>
          {children}
        </div>
      );
    case 'table':
      return (
        <table
          {...attributes}
          data-pg="table"
          className={`scribe-table w-full border-collapse border border-gray-400 dark:border-gray-600 break-words ${element.tableStyle === 'striped' ? 'striped-table' : ''}`}
          style={{ tableLayout: 'fixed' }}
        >
          <tbody>{children}</tbody>
        </table>
      );
    case 'table-row':
      return <tr {...attributes} style={{ height: element.height }}>{children}</tr>;
    case 'table-cell':
      return <TableCell {...props} />;
    case 'table-of-contents':
      return <TableOfContentsBlock {...props} />;
    default:
      return <p {...attributes} data-pg="split" style={style}>{children}</p>;
  }
};

// Memoized so unchanged blocks skip re-rendering while typing.
export const MemoizedElement = React.memo(ElementView);
export const MemoizedLeaf = React.memo(Leaf);
