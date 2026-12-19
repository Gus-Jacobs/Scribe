import React from 'react';
import { Editor, Transforms } from 'slate';
import { ReactEditor, useSlate } from 'slate-react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, AppWindow, ArrowRightToLine, Baseline, Bold, BookMarked, ClipboardPaste,
  Code, Copy, FilePlus, FileText, FolderOpen, Footprints, Hash, Highlighter, History, Image, IndentDecrease, IndentIncrease,
  Info, Italic, Keyboard, Link, List, ListChecks, ListOrdered, ListTree, MessageSquare, Minus, Omega, Paintbrush, PanelTop, Printer,
  Quote, Redo2, RemoveFormatting, Ruler, Save, SaveAll, Scissors, ScrollText, Search, SeparatorHorizontal, Settings, Shapes,
  Share2, Strikethrough, Subscript, Superscript, Table, TableOfContents, Underline, Undo2, WrapText, X, ZoomIn, ZoomOut,
  AArrowDown, AArrowUp, Download, RectangleHorizontal, RectangleVertical, Palette,
} from 'lucide-react';
import { CustomElement, MarkFormat } from '../CustomTypes';
import { FONT_SIZES, HIGHLIGHT_COLORS, TABLE_STYLES, TEXT_COLORS } from '../data/constants';
import { DEFAULT_FONT_LABEL } from '../data/fonts';
import type { RibbonTabName } from '../data/tutorials';
import { themes } from '../data/themes';
import type { RecentFile } from '../global';
import { DocSettings, MARGIN_PRESETS, PAGE_SIZES, PageSizeName } from '../shared/document';
import {
  changeIndent, closest, closestListItem, currentParagraphStyle, isFirstLineMode, liftListItem, nestListItem,
  PARAGRAPH_STYLES, ParagraphStyle, setParagraphStyle, textBlockEntries, toggleChecklist, toggleFirstLine,
} from '../editor/commands';
import { addMarkData, isBlockActive, isLinkActive, isMarkActive, toggleMark } from '../editor/formatting';
import Combobox from './Combobox';
import { Divider, Group, MenuButton, MenuItem, Popover, RibbonButton, usePopover } from './controls';
import { TableSizePicker } from './modals/InsertModals';
import TitleBar from './TitleBar';

export const RIBBON_TABS: RibbonTabName[] = ['File', 'Home', 'Insert', 'Layout', 'References', 'View'];

export interface RibbonActions {
  newDocument: () => void;
  openDocument: () => void;
  openRecent: (filePath: string) => void;
  loadRecent: () => void;
  clearRecent: () => void;
  save: () => void;
  saveAs: () => void;
  exportAs: (ext: string) => void;
  exportPdf: () => void;
  print: () => void;
  sharePdf: () => void;
  copyAllText: () => void;
  showInFolder: () => void;
  newWindow: () => void;
  feedback: () => void;
  about: () => void;
  closeWindow: () => void;

  undo: () => void;
  redo: () => void;
  togglePainter: (sticky: boolean) => void;
  find: () => void;
  link: () => void;
  image: () => void;
  table: (rows: number, cols: number) => void;
  pageBreak: () => void;
  horizontalRule: () => void;
  symbol: () => void;
  icon: () => void;
  footnote: () => void;
  citation: () => void;
  toc: () => void;
  clearFormatting: () => void;
  list: (type: 'bulleted-list' | 'numbered-list') => void;

  pageSetup: () => void;
  headerFooter: () => void;
  updateSettings: (fn: (s: DocSettings) => DocSettings) => void;

  setPageView: (on: boolean) => void;
  toggleOutline: () => void;
  zoom: (z: number | 'in' | 'out') => void;
  shortcuts: () => void;
  settings: () => void;
  setTheme: (theme: string) => void;
}

const focusEditor = (editor: Editor) => {
  try {
    ReactEditor.focus(editor);
  } catch {
    /* not mounted */
  }
};

/** Run a formatting command and put the focus back into the document. */
const run = (editor: Editor, fn: () => void) => () => {
  fn();
  focusEditor(editor);
};

const HEADING_SIZES: Record<string, number> = { 'heading-one': 24, 'heading-two': 18, 'heading-three': 14 };

const currentFont = (editor: Editor): string => {
  const marks = Editor.marks(editor) as { fontFamily?: string } | null;
  return marks?.fontFamily ?? DEFAULT_FONT_LABEL;
};

const currentSize = (editor: Editor): string => {
  const marks = Editor.marks(editor) as { fontSize?: number } | null;
  if (marks?.fontSize) return String(marks.fontSize);
  const block = textBlockEntries(editor)[0];
  return String(block ? HEADING_SIZES[block[0].type] ?? 12 : 12);
};

const stepSize = (editor: Editor, dir: 1 | -1) => {
  const size = parseFloat(currentSize(editor));
  const next = dir > 0 ? FONT_SIZES.find(s => s > size) ?? Math.min(400, size + 8) : [...FONT_SIZES].reverse().find(s => s < size) ?? Math.max(1, size - 1);
  addMarkData(editor, 'fontSize', next);
};

const currentAlign = (editor: Editor): string => {
  const block = textBlockEntries(editor)[0];
  return ((block?.[0] as { align?: string } | undefined)?.align) ?? 'left';
};

const currentLineHeight = (editor: Editor): number | undefined =>
  (textBlockEntries(editor)[0]?.[0] as { lineHeight?: number } | undefined)?.lineHeight;

export const setAlign = (editor: Editor, align: string) => {
  Editor.withoutNormalizing(editor, () => {
    for (const [, path] of textBlockEntries(editor)) {
      if (align === 'left') Transforms.unsetNodes(editor, 'align', { at: path });
      else Transforms.setNodes(editor, { align } as Partial<CustomElement>, { at: path });
    }
  });
};

const setLineHeight = (editor: Editor, value: number | null) => {
  Editor.withoutNormalizing(editor, () => {
    for (const [, path] of textBlockEntries(editor)) {
      if (value === null) Transforms.unsetNodes(editor, 'lineHeight', { at: path });
      else Transforms.setNodes(editor, { lineHeight: value } as Partial<CustomElement>, { at: path });
    }
  });
};

/** Indent: nests list items, otherwise moves the whole paragraph by 0.5in. */
export const indentSelection = (editor: Editor, dir: 1 | -1) => {
  if (closestListItem(editor)) {
    if (dir > 0) nestListItem(editor);
    else liftListItem(editor);
  } else {
    changeIndent(editor, dir);
  }
};

const LINE_SPACINGS: { value: number | null; label: string }[] = [
  { value: null, label: 'Single' },
  { value: 1.15, label: '1.15' },
  { value: 1.5, label: '1.5' },
  { value: 2, label: 'Double' },
  { value: 2.5, label: '2.5' },
  { value: 3, label: '3' },
];

const ColorButton = ({
  editor,
  mark,
  colors,
  label,
  icon,
  defaultColor,
}: {
  editor: Editor;
  mark: 'color' | 'backgroundColor';
  colors: string[];
  label: string;
  icon: React.ReactNode;
  defaultColor: string;
}) => {
  const { open, setOpen, anchorRef } = usePopover();
  const marks = Editor.marks(editor) as Record<string, string> | null;
  const current = marks?.[mark];
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        title={label}
        aria-label={label}
        className={`h-8 px-1.5 rounded-md flex flex-col items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 ${open ? 'bg-black/10 dark:bg-white/15' : ''}`}
        onMouseDown={e => {
          e.preventDefault();
          setOpen(o => !o);
        }}
      >
        <span className="[&_svg]:w-4 [&_svg]:h-4">{icon}</span>
        <span className="w-4 h-1 rounded-sm -mt-0.5 border border-black/10" style={{ backgroundColor: current ?? defaultColor }} />
      </button>
      <Popover anchor={anchorRef} open={open} onClose={() => setOpen(false)}>
        <div className="p-2 w-52">
          <div className="grid grid-cols-7 gap-1.5">
            {colors.map(c => (
              <button
                key={c}
                title={c}
                aria-label={`${label} ${c}`}
                className="w-6 h-6 rounded-full border border-black/15 hover:scale-110 transition-transform"
                style={{ backgroundColor: c }}
                onMouseDown={e => {
                  e.preventDefault();
                  addMarkData(editor, mark as MarkFormat, c);
                  setOpen(false);
                  focusEditor(editor);
                }}
              />
            ))}
          </div>
          <div className="flex items-center justify-between mt-2 gap-2">
            <button
              className="text-xs px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
              onMouseDown={e => {
                e.preventDefault();
                Editor.removeMark(editor, mark);
                setOpen(false);
                focusEditor(editor);
              }}
            >
              {mark === 'color' ? 'Automatic' : 'No highlight'}
            </button>
            <label className="text-xs flex items-center gap-1 cursor-pointer">
              More…
              <input
                type="color"
                className="w-6 h-6 p-0 border-0 bg-transparent cursor-pointer"
                onChange={e => addMarkData(editor, mark as MarkFormat, e.target.value)}
              />
            </label>
          </div>
        </div>
      </Popover>
    </>
  );
};

const VIVID_THEMES = new Set(['ocean', 'sunset', 'forest', 'lavender']);

const StyleBox = ({ editor }: { editor: Editor }) => {
  const { open, setOpen, anchorRef } = usePopover();
  const style = currentParagraphStyle(editor);
  const label = style === 'mixed' ? 'Mixed' : PARAGRAPH_STYLES.find(s => s.value === style)?.label ?? 'Normal text';
  const preview: Record<ParagraphStyle, string> = {
    paragraph: 'text-sm',
    'heading-one': 'text-2xl font-bold',
    'heading-two': 'text-xl font-bold',
    'heading-three': 'text-base font-bold',
    'block-quote': 'text-sm italic border-l-4 border-gray-300 pl-2 opacity-80',
  };
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        data-tour="styles"
        title={'Paragraph style\nNormal text, headings or a quote'}
        aria-label="Paragraph style"
        className="h-8 w-[132px] px-2 rounded-md flex items-center justify-between text-sm border border-black/15 dark:border-white/20 bg-white/80 dark:bg-gray-900/40 text-gray-900 dark:text-gray-100"
        onMouseDown={e => {
          e.preventDefault();
          setOpen(o => !o);
        }}
      >
        <span className="truncate">{label}</span>
        <span className="opacity-60 text-xs">▾</span>
      </button>
      <Popover anchor={anchorRef} open={open} onClose={() => setOpen(false)}>
        <div className="w-64">
          {PARAGRAPH_STYLES.map(s => (
            <button
              key={s.value}
              className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-blue-500/10 ${style === s.value ? 'bg-blue-500/5' : ''}`}
              onMouseDown={e => {
                e.preventDefault();
                setParagraphStyle(editor, s.value);
                setOpen(false);
                focusEditor(editor);
              }}
            >
              <span className={preview[s.value]}>{s.label}</span>
              {s.shortcut && <span className="text-xs opacity-50">{s.shortcut}</span>}
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
};

const TableButton = ({ onPick }: { onPick: (r: number, c: number) => void }) => {
  const { open, setOpen, anchorRef } = usePopover();
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        data-tour="table"
        title={'Table\nPick the size; Tab moves between cells'}
        aria-label="Table"
        className={`h-8 px-1.5 rounded-md flex items-center gap-1 text-sm [&_svg]:w-[18px] [&_svg]:h-[18px] ${open ? 'bg-black/10 dark:bg-white/15' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
        onMouseDown={e => {
          e.preventDefault();
          setOpen(o => !o);
        }}
      >
        <Table /> <span>Table</span>
      </button>
      <Popover anchor={anchorRef} open={open} onClose={() => setOpen(false)}>
        <TableSizePicker
          onPick={(r, c) => {
            setOpen(false);
            onPick(r, c);
          }}
        />
      </Popover>
    </>
  );
};

const Ribbon = ({
  tab,
  onTab,
  actions,
  settings,
  fonts,
  popularFonts,
  recent,
  pandoc,
  painterActive,
  pageView,
  showOutline,
  zoom,
  theme,
  filePath,
  toolbarClassName,
  toolbarStyle,
  rightSlot,
  windowTitle,
  themeKey,
}: {
  tab: RibbonTabName;
  onTab: (tab: RibbonTabName) => void;
  actions: RibbonActions;
  settings: DocSettings;
  fonts: string[];
  popularFonts: string[];
  recent: RecentFile[];
  pandoc: boolean;
  painterActive: boolean;
  pageView: boolean;
  showOutline: boolean;
  zoom: number;
  theme: string;
  filePath: string | null;
  toolbarClassName: string;
  toolbarStyle?: React.CSSProperties;
  rightSlot: React.ReactNode;
  /** Shown in the themed title bar (Windows/Linux). */
  windowTitle: string;
  /** Changes whenever the theme's colors do, so the title bar can re-tint the OS buttons. */
  themeKey: string;
}) => {
  const editor = useSlate();
  const a = actions;
  // Colorful themes have a dark, tinted toolbar where blue text is hard to read.
  const vivid = VIVID_THEMES.has(themeKey);
  const mark = (format: MarkFormat, label: string, icon: React.ReactNode, shortcut?: Parameters<typeof RibbonButton>[0]['shortcut']) => (
    <RibbonButton label={label} shortcut={shortcut} icon={icon} active={isMarkActive(editor, format)} onAction={run(editor, () => toggleMark(editor, format))} />
  );
  const align = currentAlign(editor);
  const inTable = !!closest(editor, 'table');
  const lineHeight = currentLineHeight(editor);
  const canUndo = editor.history.undos.length > 0;
  const canRedo = editor.history.redos.length > 0;

  const exportItems: MenuItem[] = [
    { label: 'PDF…', hint: 'Best for sharing and printing', icon: <FileText />, onSelect: a.exportPdf },
    { label: 'Word document (.docx)…', hint: 'Opens in Microsoft Word, Google Docs, Pages', onSelect: () => a.exportAs('docx') },
    {
      label: 'OpenDocument (.odt)…',
      hint: pandoc ? 'LibreOffice and OpenOffice' : 'Needs Pandoc (free) — see About',
      disabled: !pandoc,
      onSelect: () => a.exportAs('odt'),
    },
    { label: 'Rich Text (.rtf)…', hint: pandoc ? 'Works almost everywhere' : 'Needs Pandoc (free) — see About', disabled: !pandoc, onSelect: () => a.exportAs('rtf') },
    { label: 'Markdown (.md)…', onSelect: () => a.exportAs('md') },
    { label: 'Web page (.html)…', onSelect: () => a.exportAs('html') },
    { label: 'Plain text (.txt)…', onSelect: () => a.exportAs('txt') },
  ];

  const recentItems = (): MenuItem[] => {
    if (recent.length === 0) return [{ label: 'No recent files yet', disabled: true }];
    return [
      ...recent.map(r => ({
        label: r.fileName,
        hint: r.exists ? r.filePath : `Missing: ${r.filePath}`,
        disabled: !r.exists,
        onSelect: () => a.openRecent(r.filePath),
      })),
      { label: '', separator: true },
      { label: 'Clear recent files', onSelect: a.clearRecent },
    ];
  };

  const page = settings.page;
  const hf = settings.headerFooter;
  const setPageSize = (size: PageSizeName) => a.updateSettings(s => ({ ...s, page: { ...s.page, size } }));
  const setOrientation = (orientation: 'portrait' | 'landscape') => a.updateSettings(s => ({ ...s, page: { ...s.page, orientation } }));
  const marginName = MARGIN_PRESETS.find(
    p => p.margins.top === page.margins.top && p.margins.bottom === page.margins.bottom && p.margins.left === page.margins.left && p.margins.right === page.margins.right
  )?.name;

  const pageNumberPreset = (headerText: string, footerText: string, headerAlign = hf.headerAlign, footerAlign = hf.footerAlign) =>
    a.updateSettings(s => ({ ...s, headerFooter: { ...s.headerFooter, headerText, footerText, headerAlign, footerAlign } }));

  const body = (() => {
    switch (tab) {
      case 'File':
        return (
          <>
            <Group label="Document">
              <RibbonButton label="New" shortcut="new" hint="Blank page or a template" tour="new" icon={<FilePlus />} text="New" onAction={a.newDocument} />
              <RibbonButton label="Open" shortcut="open" hint="Also: drag a file onto the window" icon={<FolderOpen />} text="Open" onAction={a.openDocument} />
              <MenuButton label="Recent files" tour="recent" icon={<History />} text="Recent" items={recentItems} onOpen={a.loadRecent} />
              <RibbonButton label="New window" shortcut="newWindow" hint="Work on two documents side by side" icon={<AppWindow />} onAction={a.newWindow} />
            </Group>
            <Divider />
            <Group label="Save">
              <RibbonButton label="Save" shortcut="save" icon={<Save />} text="Save" onAction={a.save} />
              <RibbonButton label="Save as" shortcut="saveAs" hint="Save under a new name or format" icon={<SaveAll />} onAction={a.saveAs} />
              <MenuButton label="Export a copy" hint="PDF, Word, Markdown and more" tour="export" icon={<Download />} text="Export" items={exportItems} />
              <RibbonButton label="Print" shortcut="print" icon={<Printer />} onAction={a.print} />
            </Group>
            <Divider />
            <Group label="Share">
              <MenuButton
                label="Share"
                tour="share"
                icon={<Share2 />}
                text="Share"
                items={[
                  { label: 'Save as PDF and show in folder…', hint: 'Ready to attach to an email or upload', icon: <FileText />, onSelect: a.sharePdf },
                  { label: 'Copy all text', hint: 'Paste it into an email or message', icon: <Copy />, onSelect: a.copyAllText },
                  { label: 'Show file in folder', hint: filePath ? filePath : 'Save the document first', disabled: !filePath, icon: <FolderOpen />, onSelect: a.showInFolder },
                ]}
              />
            </Group>
            <Divider />
            <Group label="Scribe">
              <RibbonButton label="Send feedback" hint="Report a bug or ask for a feature" icon={<MessageSquare />} onAction={a.feedback} />
              <RibbonButton label="About Scribe" hint="Version and updates" icon={<Info />} onAction={a.about} />
              <RibbonButton label="Close window" icon={<X />} onAction={a.closeWindow} />
            </Group>
          </>
        );

      case 'Home':
        return (
          <>
            <Group label="Edit">
              <RibbonButton label="Undo" shortcut="undo" icon={<Undo2 />} disabled={!canUndo} onAction={a.undo} />
              <RibbonButton label="Redo" shortcut="redo" icon={<Redo2 />} disabled={!canRedo} onAction={a.redo} />
              <RibbonButton label="Cut" hint="Ctrl+X" icon={<Scissors />} onAction={() => document.execCommand('cut')} />
              <RibbonButton label="Copy" hint="Ctrl+C" icon={<Copy />} onAction={() => document.execCommand('copy')} />
              <RibbonButton label="Paste" hint={'Ctrl+V\nRight-click for “Paste as plain text”'} icon={<ClipboardPaste />} onAction={() => document.execCommand('paste')} />
              <button
                type="button"
                data-tour="painter"
                title={'Format painter\nCopy the look of this text, then select text to paint it. Double-click to paint several places.'}
                aria-label="Format painter"
                aria-pressed={painterActive}
                className={`h-8 min-w-[2rem] px-1.5 rounded-md flex items-center justify-center [&_svg]:w-[18px] [&_svg]:h-[18px] ${
                  painterActive ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300' : 'hover:bg-black/5 dark:hover:bg-white/10'
                }`}
                onMouseDown={e => {
                  e.preventDefault();
                  if (e.button === 0) a.togglePainter(e.detail >= 2);
                }}
              >
                <Paintbrush />
              </button>
            </Group>
            <Divider />
            <Group label="Text">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <StyleBox editor={editor} />
                  <Combobox
                    label="Font"
                    hint="Fonts installed on this computer"
                    tour="font"
                    width={150}
                    value={currentFont(editor)}
                    options={fonts}
                    sections={popularFonts.length > 0 ? [{ title: 'Popular', options: popularFonts }] : undefined}
                    renderOption={f => <span style={{ fontFamily: `"${f}"` }}>{f}</span>}
                    onCommit={f => {
                      addMarkData(editor, 'fontFamily', f);
                      focusEditor(editor);
                    }}
                  />
                  <Combobox
                    label="Font size"
                    hint="Points, like Word. You can type any size."
                    width={62}
                    numeric
                    value={currentSize(editor)}
                    options={FONT_SIZES.map(String)}
                    onCommit={v => {
                      const n = Math.round(parseFloat(v) * 2) / 2;
                      if (Number.isFinite(n) && n >= 1 && n <= 400) addMarkData(editor, 'fontSize', n);
                      focusEditor(editor);
                    }}
                  />
                  <RibbonButton label="Bigger text" icon={<AArrowUp />} onAction={run(editor, () => stepSize(editor, 1))} />
                  <RibbonButton label="Smaller text" icon={<AArrowDown />} onAction={run(editor, () => stepSize(editor, -1))} />
                </div>
                <div className="flex items-center gap-0.5">
                  {mark('bold', 'Bold', <Bold />, 'bold')}
                  {mark('italic', 'Italic', <Italic />, 'italic')}
                  {mark('underline', 'Underline', <Underline />, 'underline')}
                  {mark('strikethrough', 'Strikethrough', <Strikethrough />, 'strikethrough')}
                  {mark('superscript', 'Superscript', <Superscript />, 'superscript')}
                  {mark('subscript', 'Subscript', <Subscript />, 'subscript')}
                  {mark('code', 'Code', <Code />)}
                  <ColorButton editor={editor} mark="color" colors={TEXT_COLORS} label="Text color" icon={<Baseline />} defaultColor="#000000" />
                  <ColorButton editor={editor} mark="backgroundColor" colors={HIGHLIGHT_COLORS.filter(c => c !== '#ffffff')} label="Highlight" icon={<Highlighter />} defaultColor="transparent" />
                  <RibbonButton label="Clear formatting" shortcut="clearFormatting" icon={<RemoveFormatting />} onAction={a.clearFormatting} />
                </div>
              </div>
            </Group>
            <Divider />
            <Group label="Paragraph">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-0.5">
                  <RibbonButton label="Bulleted list" shortcut="bulletedList" icon={<List />} active={isBlockActive(editor, 'bulleted-list')} onAction={run(editor, () => a.list('bulleted-list'))} />
                  <RibbonButton label="Numbered list" shortcut="numberedList" icon={<ListOrdered />} active={isBlockActive(editor, 'numbered-list')} onAction={run(editor, () => a.list('numbered-list'))} />
                  <RibbonButton
                    label="Checklist"
                    shortcut="checklist"
                    hint="A to-do list with tick boxes"
                    tour="checklist"
                    icon={<ListChecks />}
                    active={isBlockActive(editor, 'check-list-item')}
                    onAction={run(editor, () => toggleChecklist(editor))}
                  />
                  <span className="w-px h-5 bg-black/10 dark:bg-white/10 mx-1" />
                  <RibbonButton label="Quote" icon={<Quote />} active={isBlockActive(editor, 'block-quote')} onAction={run(editor, () => setParagraphStyle(editor, isBlockActive(editor, 'block-quote') ? 'paragraph' : 'block-quote'))} />
                  <MenuButton
                    label="Line spacing"
                    icon={<WrapText />}
                    items={LINE_SPACINGS.map(ls => ({
                      label: ls.label,
                      checked: (lineHeight ?? null) === ls.value,
                      onSelect: () => {
                        setLineHeight(editor, ls.value);
                        focusEditor(editor);
                      },
                    }))}
                  />
                </div>
                <div className="flex items-center gap-0.5">
                  <RibbonButton label="Align left" shortcut="alignLeft" icon={<AlignLeft />} active={align === 'left'} onAction={run(editor, () => setAlign(editor, 'left'))} />
                  <RibbonButton label="Center" shortcut="alignCenter" icon={<AlignCenter />} active={align === 'center'} onAction={run(editor, () => setAlign(editor, 'center'))} />
                  <RibbonButton label="Align right" shortcut="alignRight" icon={<AlignRight />} active={align === 'right'} onAction={run(editor, () => setAlign(editor, 'right'))} />
                  <RibbonButton label="Justify" shortcut="alignJustify" icon={<AlignJustify />} active={align === 'justify'} onAction={run(editor, () => setAlign(editor, 'justify'))} />
                </div>
              </div>
            </Group>
            <Divider />
            <Group label="Indent" tour="indent">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-0.5">
                  <RibbonButton label="Decrease indent" shortcut="outdent" hint="Shift+Tab also works" icon={<IndentDecrease />} onAction={run(editor, () => indentSelection(editor, -1))} />
                  <RibbonButton label="Increase indent" shortcut="indent" hint="Moves the whole paragraph 0.5 in" icon={<IndentIncrease />} onAction={run(editor, () => indentSelection(editor, 1))} />
                </div>
                <div className="flex items-center gap-0.5">
                  <RibbonButton
                    label="First line"
                    hint={'Indent only the first line by 0.5 in\nTab at the start of a paragraph does the same'}
                    icon={<ArrowRightToLine />}
                    text="First line"
                    className="!text-xs"
                    active={isFirstLineMode(editor, 'firstLine')}
                    onAction={run(editor, () => toggleFirstLine(editor, 'firstLine'))}
                  />
                  <RibbonButton
                    label="Hanging"
                    hint="Keep the first line out and indent the rest (for Works Cited and bibliographies)"
                    icon={<IndentDecrease />}
                    text="Hanging"
                    className="!text-xs"
                    active={isFirstLineMode(editor, 'hanging')}
                    onAction={run(editor, () => toggleFirstLine(editor, 'hanging'))}
                  />
                </div>
              </div>
            </Group>
            <Divider />
            <Group label="Find">
              <RibbonButton label="Find & replace" shortcut="find" hint="Ctrl+H to replace" tour="find" icon={<Search />} onAction={a.find} />
            </Group>
          </>
        );

      case 'Insert':
        return (
          <>
            <Group label="Media">
              <RibbonButton label="Picture" hint="Or paste / drag an image into the page" icon={<Image />} text="Picture" onAction={a.image} />
              <TableButton onPick={a.table} />
              {inTable && (
                <MenuButton
                  label="Table style"
                  icon={<Palette />}
                  items={TABLE_STYLES.map(style => ({
                    label: style === 'plain' ? 'Plain' : 'Striped rows',
                    onSelect: () => {
                      const t = closest(editor, 'table');
                      if (t) Transforms.setNodes(editor, { tableStyle: style } as Partial<CustomElement>, { at: t[1] });
                    },
                  }))}
                />
              )}
            </Group>
            <Divider />
            <Group label="Text">
              <RibbonButton label="Link" shortcut="link" icon={<Link />} text="Link" active={isLinkActive(editor)} onAction={a.link} />
              <RibbonButton label="Symbol" hint="© ™ → ½ and more, as real text" icon={<Omega />} onAction={a.symbol} />
              <RibbonButton label="Icon" hint="Small pictures and emoji" icon={<Shapes />} onAction={a.icon} />
            </Group>
            <Divider />
            <Group label="Page">
              <RibbonButton label="Page break" shortcut="pageBreak" hint="Start a new page here" icon={<SeparatorHorizontal />} text="Page break" onAction={a.pageBreak} />
              <RibbonButton label="Horizontal line" hint={'Also: type --- and press Enter'} icon={<Minus />} onAction={a.horizontalRule} />
            </Group>
          </>
        );

      case 'Layout':
        return (
          <>
            <Group label="Page">
              <MenuButton
                label="Paper size"
                icon={<FileText />}
                text={page.size === 'a4' ? 'A4' : page.size === 'legal' ? 'Legal' : 'Letter'}
                items={(Object.keys(PAGE_SIZES) as PageSizeName[]).map(k => ({ label: PAGE_SIZES[k].label, checked: page.size === k, onSelect: () => setPageSize(k) }))}
              />
              <MenuButton
                label="Orientation"
                icon={page.orientation === 'portrait' ? <RectangleVertical /> : <RectangleHorizontal />}
                text={page.orientation === 'portrait' ? 'Portrait' : 'Landscape'}
                items={[
                  { label: 'Portrait', checked: page.orientation === 'portrait', onSelect: () => setOrientation('portrait') },
                  { label: 'Landscape', checked: page.orientation === 'landscape', onSelect: () => setOrientation('landscape') },
                ]}
              />
              <MenuButton
                label="Margins"
                icon={<Ruler />}
                text={marginName ?? 'Custom'}
                items={[
                  ...MARGIN_PRESETS.map(p => ({
                    label: p.name,
                    hint: `Top ${p.margins.top}" · Bottom ${p.margins.bottom}" · Left ${p.margins.left}" · Right ${p.margins.right}"`,
                    checked: marginName === p.name,
                    onSelect: () => a.updateSettings(s => ({ ...s, page: { ...s.page, margins: { ...p.margins } } })),
                  })),
                  { label: '', separator: true },
                  { label: 'Custom margins…', onSelect: a.pageSetup },
                ]}
              />
              <RibbonButton label="Page setup" hint="Paper, orientation and exact margins" tour="page-setup" icon={<Settings />} text="Page setup" onAction={a.pageSetup} />
            </Group>
            <Divider />
            <Group label="Header & footer">
              <RibbonButton label="Header & footer" hint="Text on every page; double-click a page's top or bottom margin" tour="header-footer" icon={<PanelTop />} text="Header & footer" onAction={a.headerFooter} />
              <MenuButton
                label="Page numbers"
                icon={<Hash />}
                text="Page numbers"
                items={[
                  { label: 'Bottom center', hint: '1, 2, 3…', onSelect: () => pageNumberPreset(hf.headerText.includes('{page}') ? '' : hf.headerText, '{page}', hf.headerAlign, 'center') },
                  { label: 'Bottom center, “Page 1 of 5”', onSelect: () => pageNumberPreset(hf.headerText.includes('{page}') ? '' : hf.headerText, 'Page {page} of {pages}', hf.headerAlign, 'center') },
                  { label: 'Bottom right', onSelect: () => pageNumberPreset(hf.headerText.includes('{page}') ? '' : hf.headerText, '{page}', hf.headerAlign, 'right') },
                  { label: 'Top right', onSelect: () => pageNumberPreset('{page}', hf.footerText.includes('{page}') ? '' : hf.footerText, 'right', hf.footerAlign) },
                  { label: 'MLA (last name + number, top right)', onSelect: () => pageNumberPreset('Lastname {page}', hf.footerText.includes('{page}') ? '' : hf.footerText, 'right', hf.footerAlign) },
                  { label: '', separator: true },
                  {
                    label: 'Remove page numbers',
                    danger: true,
                    onSelect: () =>
                      pageNumberPreset(hf.headerText.replace(/\s*\{pages?\}\s*/gi, ' ').trim(), hf.footerText.replace(/(Page\s*)?\{page\}(\s*of\s*\{pages\})?/gi, '').trim()),
                  },
                ]}
              />
            </Group>
            <Divider />
            <Group label="Breaks">
              <RibbonButton label="Page break" shortcut="pageBreak" icon={<SeparatorHorizontal />} text="Page break" onAction={a.pageBreak} />
            </Group>
          </>
        );

      case 'References':
        return (
          <>
            <Group label="Notes">
              <RibbonButton label="Footnote" hint="Adds a numbered note at the end of the document" icon={<Footprints />} text="Footnote" onAction={a.footnote} />
              <RibbonButton label="Citation" hint="Mark a source, e.g. (Smith, 2026)" icon={<BookMarked />} text="Citation" onAction={a.citation} />
            </Group>
            <Divider />
            <Group label="Contents">
              <RibbonButton label="Table of contents" hint="Builds itself from your headings" tour="toc" icon={<TableOfContents />} text="Table of contents" onAction={a.toc} />
            </Group>
          </>
        );

      case 'View':
        return (
          <>
            <Group label="Layout" tour="view-options">
              <RibbonButton label="Page view" hint="Separate sheets, like the printout" icon={<FileText />} text="Pages" active={pageView} onAction={() => a.setPageView(true)} />
              <RibbonButton label="Continuous view" hint="One long page with no gaps" icon={<ScrollText />} text="Continuous" active={!pageView} onAction={() => a.setPageView(false)} />
              <RibbonButton label="Outline" hint="A clickable list of your headings" icon={<ListTree />} text="Outline" active={showOutline} onAction={a.toggleOutline} />
            </Group>
            <Divider />
            <Group label={`Zoom ${Math.round(zoom * 100)}%`}>
              <RibbonButton label="Zoom out" shortcut="zoomOut" icon={<ZoomOut />} onAction={() => a.zoom('out')} />
              <RibbonButton label="100%" shortcut="zoomReset" text="100%" onAction={() => a.zoom(1)} />
              <RibbonButton label="Zoom in" shortcut="zoomIn" hint="Ctrl+scroll also zooms" icon={<ZoomIn />} onAction={() => a.zoom('in')} />
            </Group>
            <Divider />
            <Group label="Appearance">
              <MenuButton
                label="Theme"
                icon={<Palette />}
                text="Theme"
                items={['auto', ...Object.keys(themes).filter(t => t !== 'custom')].map(t => ({
                  label: t === 'auto' ? 'Match my computer' : t[0].toUpperCase() + t.slice(1),
                  checked: theme === t,
                  onSelect: () => a.setTheme(t),
                }))}
              />
            </Group>
            <Divider />
            <Group label="Help">
              <RibbonButton label="Keyboard shortcuts" shortcut="shortcuts" tour="shortcuts" icon={<Keyboard />} text="Shortcuts" onAction={a.shortcuts} />
            </Group>
          </>
        );
      default:
        return null;
    }
  })();

  return (
    <div className={`print:hidden shadow-sm relative z-20 ${toolbarClassName}`} style={toolbarStyle}>
      <TitleBar title={windowTitle} themeKey={themeKey} />
      <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10">
        <div className="flex items-center pl-2" role="tablist">
          {RIBBON_TABS.map(t => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => onTab(t)}
              className={`relative px-4 py-2.5 text-sm font-medium transition-colors ${tab === t ? (vivid ? 'font-semibold' : 'text-blue-600 dark:text-blue-400') : 'opacity-70 hover:opacity-100'}`}
            >
              {t}
              {tab === t && <span className={`absolute left-3 right-3 -bottom-px h-0.5 rounded-full ${vivid ? 'bg-current' : 'bg-blue-600 dark:bg-blue-400'}`} />}
            </button>
          ))}
        </div>
        <div className="pr-3 flex items-center gap-1.5">{rightSlot}</div>
      </div>
      <div className="flex items-stretch flex-wrap px-1 min-h-[64px]" role="tabpanel" aria-label={tab}>
        {body}
      </div>
    </div>
  );
};

export default Ribbon;
