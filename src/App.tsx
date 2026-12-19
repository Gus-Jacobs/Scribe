import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createEditor, Descendant, Editor, Element as SlateElement, Node, Range, Text, Transforms } from 'slate';
import { Editable, ReactEditor, Slate, withReact } from 'slate-react';
import { withHistory } from 'slate-history';
import { Settings } from 'lucide-react';

import { CustomElement, LinkElement, MarkFormat } from './CustomTypes';
import FloatingToolbar from './editor/FloatingToolbar';
import TableToolbar from './editor/TableToolbar';
import { insertLink, isLinkActive, toggleMark, unwrapLink } from './editor/formatting';
import {
  insertFootnote, insertHorizontalRule, insertIcon, insertImage, insertPageBreak, insertTable, insertToc,
  setParagraphStyle, toggleChecklist, toggleList,
} from './editor/commands';
import { setEditorOptions, withPlugins, withSafeHistory } from './editor/plugins';
import { htmlToSlate } from './editor/deserializeHtml';
import { handleEditorKeyDown, syncSelectionFromDom } from './editor/keyboard';
import { buildDecorate } from './editor/search';
import { copyFormat, CopiedFormat, pasteFormat } from './editor/formatPainter';
import { MemoizedElement, MemoizedLeaf, ViewContext, ViewState } from './editor/renderers';
import { generatePlainTextString } from './exporters/markdownSerializer';
import { DEFAULT_FONT_LABEL, loadFonts } from './data/fonts';
import { FONT_FACES } from './data/constants';
import { matchShortcut, ShortcutId } from './data/shortcuts';
import { templateHeaderFooter, templates } from './data/templates';
import { themes } from './data/themes';
import { compareVersions, RibbonTabName, Tutorial, TUTORIALS } from './data/tutorials';
import type { DocumentPayload, RecentFile, RecoveryEntry } from './global';
import { cloneSettings, DEFAULT_DOC_SETTINGS, DocSettings, normalizeSettings } from './shared/document';
import { clampZoom, usePrefs, useResolvedTheme } from './state/prefs';
import DonateButton from './ui/DonateButton';
import FastTooltip from './ui/FastTooltip';
import FindBar, { FindState } from './ui/FindBar';
import OutlineSidebar from './ui/OutlineSidebar';
import PageSurface from './ui/PageSurface';
import Ribbon, { indentSelection, RibbonActions, setAlign } from './ui/Ribbon';
import StatusBar, { DocStats, nextZoom } from './ui/StatusBar';
import { toast, Toaster } from './ui/toast';
import { CoachMark, findTourTarget, TutorialsMenu, useTutorials } from './ui/Tutorials';
import { AboutModal, FeedbackModal, RecoveryModal, SaveChangesModal, WelcomeModal, WhatsNewModal } from './ui/modals/AppModals';
import { CitationModal, IconModal, LinkModal, SymbolModal, TemplateModal } from './ui/modals/InsertModals';
import { HeaderFooterModal, PageSetupModal } from './ui/modals/LayoutModals';
import SettingsModal from './ui/modals/SettingsModal';
import ShortcutsModal from './ui/modals/ShortcutsModal';

// --- Constants ---------------------------------------------------------------------

const blankDocument = (): Descendant[] => [{ type: 'paragraph', children: [{ text: '' }] }];

/** Captured before anything writes to storage: did Scribe run here before? */
const HAD_PRIOR_INSTALL = (() => {
  try {
    return localStorage.getItem('theme') !== null || localStorage.getItem('scribe.lastVersion') !== null;
  } catch {
    return false;
  }
})();

const LAST_VERSION_KEY = 'scribe.lastVersion';
/** Automated tests run without welcome screens or tips. */
const IS_E2E = typeof navigator !== 'undefined' && navigator.userAgent.includes('ScribeE2E');
const PENDING_TEMPLATE_KEY = 'scribe.pendingTemplate';
const AUTOSAVE_MS = 30_000;
const OPENABLE = /\.(scribe|json|docx|pdf|odt|epub|tex|rtf|txt|md|markdown|html?)$/i;
const MARK_KEYS: MarkFormat[] = [
  'bold', 'italic', 'underline', 'strikethrough', 'code', 'fontFamily', 'fontSize', 'color', 'backgroundColor', 'superscript', 'subscript',
];

type ModalState =
  | { kind: 'templates' }
  | { kind: 'pageSetup' }
  | { kind: 'headerFooter' }
  | { kind: 'settings' }
  | { kind: 'shortcuts' }
  | { kind: 'about' }
  | { kind: 'feedback' }
  | { kind: 'link'; url: string; text: string }
  | { kind: 'citation' }
  | { kind: 'symbol' }
  | { kind: 'icon' }
  | { kind: 'recovery'; entries: RecoveryEntry[] }
  | { kind: 'whatsNew' }
  | { kind: 'welcome' }
  | { kind: 'saveChanges'; next: 'open' | 'new'; here: () => Promise<void>; newWindow: () => Promise<void> };

const countWords = (text: string): number => (text.match(/\S+/g) ?? []).length;

const computeStats = (nodes: Descendant[]): { words: number; characters: number } => {
  let words = 0;
  let characters = 0;
  for (const node of nodes) {
    const text = Node.string(node);
    words += countWords(text);
    characters += text.length;
  }
  return { words, characters };
};

const isBlank = (nodes: Descendant[]): boolean =>
  nodes.length === 1 && SlateElement.isElement(nodes[0]) && nodes[0].type === 'paragraph' && Node.string(nodes[0]) === '' &&
  nodes[0].children.every(c => Text.isText(c));

const focusEditor = (editor: Editor) => {
  try {
    ReactEditor.focus(editor);
  } catch {
    /* not mounted */
  }
};

const timeLabel = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// --- App -----------------------------------------------------------------------------

const App = () => {
  const editor = useMemo(() => withSafeHistory(withHistory(withPlugins(withReact(createEditor())))), []);
  const initialValue = useMemo(blankDocument, []);
  const [prefs, setPrefs] = usePrefs();
  const theme = useResolvedTheme(prefs.theme);

  // Document state
  const [settings, setSettings] = useState<DocSettings>(() => cloneSettings(DEFAULT_DOC_SETTINGS));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [filePath, setFilePath] = useState<string | null>(null);
  const filePathRef = useRef<string | null>(null);
  filePathRef.current = filePath;
  const [dirty, setDirtyState] = useState(false);
  const dirtyRef = useRef(false);
  const backupPendingRef = useRef(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [lastBackup, setLastBackup] = useState<Date | null>(null);

  // View state
  const [revision, setRevision] = useState(0);
  const [stats, setStats] = useState<DocStats>({ words: 0, characters: 0, selectedWords: 0 });
  const [pages, setPages] = useState(1);
  const [selectionBlock, setSelectionBlock] = useState(0);
  const [tab, setTab] = useState<RibbonTabName>('Home');
  const [modal, setModal] = useState<ModalState | null>(null);
  const modalQueue = useRef<ModalState[]>([]);
  const [find, setFind] = useState({ open: false, replace: false, token: 0 });
  const [findState, setFindState] = useState<FindState>({ query: '', matches: [], current: -1 });
  const [painter, setPainter] = useState<{ format: CopiedFormat; sticky: boolean } | null>(null);
  const modalOpenRef = useRef(false);
  modalOpenRef.current = modal !== null;
  const painterRef = useRef(painter);
  painterRef.current = painter;
  const [fonts, setFonts] = useState<{ all: string[]; popular: string[] }>({ all: FONT_FACES, popular: [] });
  const [recent, setRecent] = useState<RecentFile[]>([]);
  const [pandoc, setPandoc] = useState(false);
  const [appVersion, setAppVersion] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const statsTimer = useRef<number | null>(null);
  const selectionTimer = useRef<number | null>(null);

  // Tips
  const tutorials = useTutorials();
  const [activeTip, setActiveTip] = useState<Tutorial | null>(null);

  // --- Editor options from preferences ---
  useEffect(() => {
    setEditorOptions(editor, {
      markdownShortcuts: prefs.markdownShortcuts,
      smartQuotes: prefs.autocorrect.smartQuotes,
      dashes: prefs.autocorrect.dashes,
      capitalize: prefs.autocorrect.capitalize,
      symbols: prefs.autocorrect.symbols,
      notify: message => toast(message, { type: 'info' }),
    });
  }, [editor, prefs.markdownShortcuts, prefs.autocorrect]);

  // --- Theme ---
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // --- Modals ---
  const openModal = useCallback((m: ModalState) => setModal(m), []);
  const closeModal = useCallback(() => {
    const next = modalQueue.current.shift();
    setModal(next ?? null);
  }, []);
  const queueModal = useCallback((m: ModalState) => {
    setModal(current => {
      if (current) {
        modalQueue.current.push(m);
        return current;
      }
      return m;
    });
  }, []);

  // --- Dirty / saved state ---
  const setDirty = useCallback((value: boolean) => {
    if (dirtyRef.current === value) return;
    dirtyRef.current = value;
    setDirtyState(value);
    window.api.setDirty(value).catch(() => undefined);
  }, []);

  const markChanged = useCallback(() => {
    setDirty(true);
    backupPendingRef.current = true;
  }, [setDirty]);

  const payload = useCallback((): DocumentPayload => ({ content: editor.children as CustomElement[], settings: settingsRef.current }), [editor]);

  const isPristine = useCallback(() => !dirtyRef.current && !filePathRef.current, []);

  const refreshStats = useCallback(() => {
    const s = computeStats(editor.children);
    setStats(prev => ({ ...prev, ...s }));
  }, [editor]);

  // --- Load a document into this window ---
  const loadDocument = useCallback(
    (content: Descendant[], docSettings: DocSettings, opts: { filePath?: string | null; dirty?: boolean } = {}) => {
      const value = Array.isArray(content) && content.length > 0 ? content : blankDocument();
      Editor.withoutNormalizing(editor, () => {
        editor.children = value;
        editor.selection = null;
        editor.marks = null;
      });
      Editor.normalize(editor, { force: true });
      editor.history = { undos: [], redos: [] };
      setSettings(normalizeSettings(docSettings));
      setFilePath(opts.filePath ?? null);
      filePathRef.current = opts.filePath ?? null;
      setFindState({ query: '', matches: [], current: -1 });
      setPainter(null);
      editor.onChange();
      setRevision(r => r + 1);
      refreshStats();
      if (opts.dirty) markChanged();
      else {
        setDirty(false);
        backupPendingRef.current = false;
      }
      setLastSaved(null);
      scrollRef.current?.scrollTo({ top: 0 });
      window.setTimeout(() => {
        try {
          Transforms.select(editor, Editor.start(editor, []));
        } catch {
          /* empty */
        }
        focusEditor(editor);
      }, 0);
    },
    [editor, markChanged, refreshStats, setDirty]
  );

  // --- Change tracking ---
  const handleChange = useCallback(() => {
    const ops = editor.operations;
    const contentChanged = ops.some(op => op.type !== 'set_selection');
    if (contentChanged) {
      markChanged();
      setRevision(r => r + 1);
      if (statsTimer.current !== null) window.clearTimeout(statsTimer.current);
      statsTimer.current = window.setTimeout(refreshStats, 300);
    }
    if (selectionTimer.current !== null) window.clearTimeout(selectionTimer.current);
    selectionTimer.current = window.setTimeout(() => {
      const sel = editor.selection;
      let selectedWords = 0;
      if (sel && !Range.isCollapsed(sel)) {
        try {
          selectedWords = countWords(Editor.string(editor, sel));
        } catch {
          selectedWords = 0;
        }
      }
      setStats(prev => (prev.selectedWords === selectedWords ? prev : { ...prev, selectedWords }));
      setSelectionBlock(sel ? sel.anchor.path[0] ?? 0 : 0);
    }, 120);
  }, [editor, markChanged, refreshStats]);

  // --- Autosave & emergency backup ---
  useEffect(() => {
    const backup = async (): Promise<boolean> => {
      try {
        const result = await window.api.autosave(payload());
        if (result.success) {
          backupPendingRef.current = false;
          setLastBackup(new Date());
        }
        return result.success;
      } catch {
        return false;
      }
    };
    // Kept even if the UI crashes, so the error screen can save the work.
    window.__scribeEmergencyBackup = backup;
    const id = window.setInterval(() => {
      if (backupPendingRef.current && dirtyRef.current) void backup();
    }, AUTOSAVE_MS);
    return () => window.clearInterval(id);
  }, [payload]);

  // --- File operations ---
  const openHere = useCallback(
    async (path: string) => {
      const result = await window.api.openPath(path);
      if (!result.success) {
        toast(result.error ? `Couldn’t open the file. ${result.error}` : 'Couldn’t open the file.', { type: 'error', duration: 7000 });
        return;
      }
      try {
        let content: Descendant[];
        if (result.fileType === 'html-import') content = htmlToSlate(String(result.content)) as Descendant[];
        else content = (typeof result.content === 'string' ? JSON.parse(result.content) : result.content) as Descendant[];
        loadDocument(content, normalizeSettings(result.settings), { filePath: result.filePath ?? null });
        if (result.fileName?.toLowerCase().endsWith('.pdf')) {
          toast('PDF imported (beta). Text and layout are rebuilt, so check the formatting. Use Save As to keep it as .docx or .scribe.', {
            type: 'info',
            duration: 9000,
          });
        }
        window.api.getRecentFiles().then(setRecent).catch(() => undefined);
      } catch (error) {
        toast(`Couldn’t read that file: ${(error as Error).message}`, { type: 'error' });
      }
    },
    [loadDocument]
  );

  /**
   * Replace this window's document, or ask first. An empty or saved document is
   * just replaced; one with unsaved changes asks: save, delete changes, or use a
   * new window instead.
   */
  const replaceOrAsk = useCallback(
    (next: 'open' | 'new', here: () => Promise<void>, newWindow: () => Promise<void>) => {
      if (!dirtyRef.current || isBlank(editor.children)) {
        void here();
        return;
      }
      setModal({ kind: 'saveChanges', next, here, newWindow });
    },
    [editor]
  );

  const openPath = useCallback(
    async (path: string) => {
      replaceOrAsk('open', () => openHere(path), async () => void (await window.api.newWindow({ openPath: path })));
    },
    [replaceOrAsk, openHere]
  );

  const openDocument = useCallback(async () => {
    const path = await window.api.pickFile();
    if (path) await openPath(path);
  }, [openPath]);

  const save = useCallback(
    async (saveAs = false): Promise<boolean> => {
      const result = saveAs ? await window.api.saveAsFile(payload()) : await window.api.saveFile(payload());
      if (result.success) {
        setDirty(false);
        backupPendingRef.current = false;
        setLastSaved(new Date());
        if (result.filePath) setFilePath(result.filePath);
        window.api.getRecentFiles().then(setRecent).catch(() => undefined);
        if (saveAs && result.fileName) toast(`Saved as ${result.fileName}`, { type: 'success', duration: 2500 });
        return true;
      }
      if (!result.canceled) toast(`Couldn’t save. ${result.error ?? ''}`, { type: 'error', duration: 8000 });
      return false;
    },
    [payload, setDirty]
  );

  const revealAction = (path?: string) =>
    path ? { label: 'Show in folder', onClick: () => void window.api.showItemInFolder(path) } : undefined;

  const exportAs = useCallback(
    async (ext: string) => {
      const result = await window.api.exportAs(payload(), ext);
      if (result.success) toast(`Exported ${result.fileName ?? ''}`, { type: 'success', action: revealAction(result.filePath), duration: 6000 });
      else if (!result.canceled) toast(`Couldn’t export. ${result.error ?? ''}`, { type: 'error', duration: 8000 });
    },
    [payload]
  );

  const exportPdf = useCallback(
    async (reveal: boolean) => {
      const result = await window.api.exportPdf(payload(), { reveal });
      if (result.success) {
        toast(reveal ? 'PDF saved. It’s selected in its folder, ready to share.' : `Saved ${result.fileName ?? 'PDF'}`, {
          type: 'success',
          action: reveal ? undefined : revealAction(result.filePath),
          duration: 6000,
        });
      } else if (!result.canceled) toast(`Couldn’t save the PDF. ${result.error ?? ''}`, { type: 'error', duration: 8000 });
    },
    [payload]
  );

  const print = useCallback(async () => {
    const result = await window.api.printDocument(payload());
    if (!result.success && !result.canceled && result.error) toast(`Couldn’t print. ${result.error}`, { type: 'error' });
  }, [payload]);

  const applyTemplate = useCallback(
    async (name: string) => {
      setModal(null);
      const template = templates[name];
      if (!template) return;
      const here = async () => {
        await window.api.newDocument().catch(() => undefined);
        const docSettings = cloneSettings(DEFAULT_DOC_SETTINGS);
        Object.assign(docSettings.headerFooter, templateHeaderFooter[name] ?? {});
        loadDocument(JSON.parse(JSON.stringify(template)) as Descendant[], docSettings);
      };
      const newWindow = async () => {
        // The new window picks the template up when it starts.
        try {
          localStorage.setItem(PENDING_TEMPLATE_KEY, name);
        } catch {
          /* storage unavailable */
        }
        await window.api.newWindow();
      };
      replaceOrAsk('new', here, newWindow);
    },
    [loadDocument, replaceOrAsk]
  );

  // --- Recovery ---
  const restoreEntry = useCallback(
    async (entry: RecoveryEntry) => {
      setModal(m => {
        if (m?.kind !== 'recovery') return m;
        const entries = m.entries.filter(e => e.id !== entry.id);
        return entries.length > 0 ? { kind: 'recovery', entries } : modalQueue.current.shift() ?? null;
      });
      if (isPristine() && isBlank(editor.children)) {
        const data = await window.api.restoreRecovery(entry.id);
        if (data) {
          loadDocument(data.content as Descendant[], normalizeSettings(data.settings), { filePath: data.filePath, dirty: true });
          toast('Your work is back. Save it to keep it.', { type: 'success' });
        } else {
          toast('That backup could not be read.', { type: 'error' });
        }
      } else {
        await window.api.newWindow({ recoverId: entry.id });
      }
    },
    [editor, isPristine, loadDocument]
  );

  const discardEntry = useCallback(async (entry: RecoveryEntry) => {
    await window.api.discardRecovery(entry.id).catch(() => undefined);
    setModal(m => {
      if (m?.kind !== 'recovery') return m;
      const entries = m.entries.filter(e => e.id !== entry.id);
      return entries.length > 0 ? { kind: 'recovery', entries } : modalQueue.current.shift() ?? null;
    });
  }, []);

  // --- Startup ---
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      loadFonts().then(setFonts).catch(() => undefined);
      window.api.getRecentFiles().then(setRecent).catch(() => undefined);
      window.api.getCapabilities().then(c => setPandoc(c.pandoc)).catch(() => undefined);

      const action = await window.api.getStartupAction().catch(() => null);
      if (action?.type === 'open') {
        await openHere(action.filePath);
      } else if (action?.type === 'recover') {
        const data = await window.api.restoreRecovery(action.id).catch(() => null);
        if (data) loadDocument(data.content as Descendant[], normalizeSettings(data.settings), { filePath: data.filePath, dirty: true });
      } else {
        let pending: string | null = null;
        try {
          pending = localStorage.getItem(PENDING_TEMPLATE_KEY);
          if (pending) localStorage.removeItem(PENDING_TEMPLATE_KEY);
        } catch {
          /* storage unavailable */
        }
        if (pending && templates[pending]) {
          const docSettings = cloneSettings(DEFAULT_DOC_SETTINGS);
          Object.assign(docSettings.headerFooter, templateHeaderFooter[pending] ?? {});
          loadDocument(JSON.parse(JSON.stringify(templates[pending])) as Descendant[], docSettings);
        }
      }

      // Offer unsaved work from a crash (this window's own, or an earlier run's).
      const entries = await window.api.getRecovery().catch(() => [] as RecoveryEntry[]);
      if (entries.length > 0) queueModal({ kind: 'recovery', entries });

      // Welcome or What's new, once per install / update.
      const info = await window.api.getAppInfo().catch(() => null);
      if (info) {
        setAppVersion(info.version);
        let last: string | null = null;
        try {
          last = localStorage.getItem(LAST_VERSION_KEY);
          localStorage.setItem(LAST_VERSION_KEY, info.version);
        } catch {
          /* storage unavailable */
        }
        if (!IS_E2E && !action) {
          if (!HAD_PRIOR_INSTALL) queueModal({ kind: 'welcome' });
          else if (!last || compareVersions(info.version, last) > 0) queueModal({ kind: 'whatsNew' });
        }
      }
      refreshStats();
      focusEditor(editor);
    })();
  }, [editor, loadDocument, openHere, queueModal, refreshStats]);

  // --- Updates ---
  useEffect(() => {
    if (!window.api?.onUpdateStatus) return;
    return window.api.onUpdateStatus(({ status }) => {
      if (status === 'available') toast('Update found. Downloading in the background…', { type: 'info' });
      else if (status === 'downloaded') {
        toast('A new version of Scribe is ready.', {
          type: 'success',
          duration: 0,
          action: { label: 'Restart now', onClick: () => window.api.restartToUpdate() },
        });
      }
    });
  }, []);

  // --- Editing commands ---
  const clearFormatting = useCallback(() => {
    const sel = editor.selection;
    if (!sel) return;
    if (Range.isCollapsed(sel)) {
      const marks = Editor.marks(editor);
      if (marks) Object.keys(marks).forEach(k => Editor.removeMark(editor, k));
    } else {
      Transforms.unsetNodes(editor, MARK_KEYS as string[], { match: Text.isText, split: true });
    }
    focusEditor(editor);
  }, [editor]);

  const toggleScript = useCallback(
    (format: 'superscript' | 'subscript') => {
      const other = format === 'superscript' ? 'subscript' : 'superscript';
      Editor.removeMark(editor, other);
      toggleMark(editor, format);
    },
    [editor]
  );

  const listAction = useCallback(
    (type: 'bulleted-list' | 'numbered-list') => {
      if (!toggleList(editor, type)) {
        if (editor.selection) toast('Lists can’t go inside a table cell. Click outside the table first.', { type: 'info' });
      }
    },
    [editor]
  );

  const openLinkModal = useCallback(() => {
    if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
    const [linkEntry] = Editor.nodes<LinkElement>(editor, { match: n => SlateElement.isElement(n) && n.type === 'link' });
    if (linkEntry) {
      const [node, path] = linkEntry;
      Transforms.select(editor, Editor.range(editor, path));
      openModal({ kind: 'link', url: node.url, text: Node.string(node) });
      return;
    }
    const sel = editor.selection;
    const text = sel && !Range.isCollapsed(sel) ? Editor.string(editor, sel) : '';
    openModal({ kind: 'link', url: '', text });
  }, [editor, openModal]);

  const insertImageFromDisk = useCallback(async () => {
    const dataUrl = await window.api.openImageDialog().catch(() => null);
    if (!dataUrl) return;
    focusEditor(editor);
    insertImage(editor, dataUrl);
  }, [editor]);

  const setZoom = useCallback(
    (z: number | 'in' | 'out') => {
      setPrefs(p => ({ zoom: clampZoom(z === 'in' ? nextZoom(p.zoom, 1) : z === 'out' ? nextZoom(p.zoom, -1) : z) }));
    },
    [setPrefs]
  );

  const togglePainter = useCallback(
    (sticky: boolean) => {
      if (!painterRef.current) syncSelectionFromDom(editor);
      setPainter(current => {
        if (current && !sticky) return null;
        const format = current?.format ?? copyFormat(editor);
        if (!format) {
          toast('Click in the text whose look you want to copy, then click the brush.', { type: 'info' });
          return null;
        }
        if (!current) toast(sticky ? 'Painting: select text to format it. Press Esc to stop.' : 'Now select the text to paint.', { type: 'info', duration: 2500 });
        return { format, sticky };
      });
    },
    [editor]
  );

  const updateSettings = useCallback(
    (fn: (s: DocSettings) => DocSettings) => {
      setSettings(prev => normalizeSettings(fn(prev)));
      markChanged();
    },
    [markChanged]
  );

  const openFind = useCallback((replace: boolean) => {
    setFind(f => ({ open: true, replace: replace || (f.open && f.replace), token: f.token + 1 }));
  }, []);

  // --- Keyboard shortcuts (outside of what the editor itself handles) ---
  const runShortcut = useCallback(
    (id: ShortcutId) => {
      const fmt = (fn: () => void) => {
        fn();
        focusEditor(editor);
      };
      switch (id) {
        case 'new': openModal({ kind: 'templates' }); break;
        case 'newWindow': void window.api.newWindow(); break;
        case 'open': void openDocument(); break;
        case 'save': void save(false); break;
        case 'saveAs': void save(true); break;
        case 'print': void print(); break;
        case 'find': openFind(false); break;
        case 'replace': openFind(true); break;
        case 'undo': editor.undo(); break;
        case 'redo': editor.redo(); break;
        case 'bold': fmt(() => toggleMark(editor, 'bold')); break;
        case 'italic': fmt(() => toggleMark(editor, 'italic')); break;
        case 'underline': fmt(() => toggleMark(editor, 'underline')); break;
        case 'strikethrough': fmt(() => toggleMark(editor, 'strikethrough')); break;
        case 'superscript': fmt(() => toggleScript('superscript')); break;
        case 'subscript': fmt(() => toggleScript('subscript')); break;
        case 'link': openLinkModal(); break;
        case 'clearFormatting': clearFormatting(); break;
        case 'alignLeft': fmt(() => setAlign(editor, 'left')); break;
        case 'alignCenter': fmt(() => setAlign(editor, 'center')); break;
        case 'alignRight': fmt(() => setAlign(editor, 'right')); break;
        case 'alignJustify': fmt(() => setAlign(editor, 'justify')); break;
        case 'numberedList': fmt(() => listAction('numbered-list')); break;
        case 'bulletedList': fmt(() => listAction('bulleted-list')); break;
        case 'checklist': fmt(() => toggleChecklist(editor)); break;
        case 'indent': fmt(() => indentSelection(editor, 1)); break;
        case 'outdent': fmt(() => indentSelection(editor, -1)); break;
        case 'normalText': fmt(() => setParagraphStyle(editor, 'paragraph')); break;
        case 'heading1': fmt(() => setParagraphStyle(editor, 'heading-one')); break;
        case 'heading2': fmt(() => setParagraphStyle(editor, 'heading-two')); break;
        case 'heading3': fmt(() => setParagraphStyle(editor, 'heading-three')); break;
        case 'zoomIn': setZoom('in'); break;
        case 'zoomOut': setZoom('out'); break;
        case 'zoomReset': setZoom(1); break;
        case 'shortcuts': openModal({ kind: 'shortcuts' }); break;
        case 'pageBreak': fmt(() => insertPageBreak(editor)); break;
      }
    },
    [editor, openModal, openDocument, save, print, openFind, toggleScript, openLinkModal, clearFormatting, listAction, setZoom]
  );


  useEffect(() => {
    const ANYWHERE: ShortcutId[] = ['new', 'newWindow', 'open', 'save', 'saveAs', 'print', 'find', 'replace', 'shortcuts', 'zoomIn', 'zoomOut', 'zoomReset'];
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && painterRef.current && !modalOpenRef.current) {
        setPainter(null);
        return;
      }
      // The editor already handled it (e.g. Ctrl+Z inside the document).
      if (e.defaultPrevented) return;
      const id = matchShortcut(e);
      if (!id) return;
      if (modalOpenRef.current) return;
      const target = e.target as HTMLElement | null;
      const inField = !!target?.closest?.('input, textarea, select');
      if (inField && !ANYWHERE.includes(id)) return;
      e.preventDefault();
      // Act on exactly what is selected right now.
      if (target?.closest?.('[data-slate-editor]')) syncSelectionFromDom(editor);
      runShortcut(id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runShortcut, editor]);

  // Ctrl + mouse wheel zooms the page.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom(e.deltaY < 0 ? 'in' : 'out');
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setZoom]);

  // --- Drag a document onto the window to open it ---
  useEffect(() => {
    const docFiles = (dt: DataTransfer | null): string[] => {
      if (!dt) return [];
      return Array.from(dt.files)
        .map(f => {
          try {
            return window.api.getPathForFile(f);
          } catch {
            return '';
          }
        })
        .filter(p => p && OPENABLE.test(p));
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      }
    };
    const onDrop = (e: DragEvent) => {
      const paths = docFiles(e.dataTransfer);
      if (paths.length === 0) {
        // Images dropped outside the page would otherwise do nothing useful.
        if (e.dataTransfer?.types.includes('Files') && !(e.target as HTMLElement)?.closest?.('[data-slate-editor]')) e.preventDefault();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const [first, ...rest] = paths;
      void openPath(first);
      rest.forEach(p => void window.api.newWindow({ openPath: p }));
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop, true);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop, true);
    };
  }, [openPath]);

  // --- Tips: show one unseen tip at a time, after a quiet moment ---
  const unseenKey = tutorials.unseen.map(t => t.id).join(',');
  useEffect(() => {
    if (IS_E2E || !prefs.showTips || modal || activeTip) return;
    const timer = window.setTimeout(() => {
      const next = tutorials.unseen.find(t => (!t.tab || t.tab === tab) && findTourTarget(t.target));
      if (next) setActiveTip(next);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [prefs.showTips, modal, activeTip, tab, unseenKey, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  const startTutorial = useCallback((t: Tutorial) => {
    setModal(null);
    if (t.tab) setTab(t.tab);
    setActiveTip(null);
    window.setTimeout(() => setActiveTip(t), 250);
  }, []);

  // --- Painter: apply on mouse-up after a selection ---
  const onEditorMouseUp = useCallback(() => {
    if (!painterRef.current) return;
    window.setTimeout(() => {
      const p = painterRef.current;
      if (!p) return;
      syncSelectionFromDom(editor);
      if (pasteFormat(editor, p.format) && !p.sticky) setPainter(null);
    }, 0);
  }, [editor]);

  // --- Renderers ---
  const renderElement = useCallback((props: Parameters<typeof MemoizedElement>[0]) => <MemoizedElement {...props} />, []);
  const renderLeaf = useCallback((props: Parameters<typeof MemoizedLeaf>[0]) => <MemoizedLeaf {...props} />, []);
  const decorate = useMemo(() => buildDecorate(findState.matches, findState.current), [findState]);
  const onKeyDown = useCallback((e: React.KeyboardEvent) => handleEditorKeyDown(editor, e), [editor]);

  const viewState = useMemo<ViewState>(
    () => ({
      pageView: prefs.pageView,
      zoom: prefs.zoom,
      openLink: (url: string) => {
        window.api.openExternal(url).then(r => {
          if (!r.success) toast('Only web (http/https) and email links can be opened.', { type: 'info' });
        });
      },
    }),
    [prefs.pageView, prefs.zoom]
  );

  // --- Ribbon actions ---
  const actions: RibbonActions = {
    newDocument: () => openModal({ kind: 'templates' }),
    openDocument: () => void openDocument(),
    openRecent: path => void openPath(path),
    loadRecent: () => void window.api.getRecentFiles().then(setRecent).catch(() => undefined),
    clearRecent: () => void window.api.clearRecentFiles().then(setRecent).catch(() => undefined),
    save: () => void save(false),
    saveAs: () => void save(true),
    exportAs: ext => void exportAs(ext),
    exportPdf: () => void exportPdf(false),
    print: () => void print(),
    sharePdf: () => void exportPdf(true),
    copyAllText: () => {
      const text = generatePlainTextString(editor.children);
      window.api
        .writeText(text)
        .then(r => toast(r.success ? 'All text copied. Paste it anywhere.' : 'Couldn’t copy the text.', { type: r.success ? 'success' : 'error', duration: 2500 }))
        .catch(() => toast('Couldn’t copy the text.', { type: 'error' }));
    },
    showInFolder: () => {
      if (filePath) void window.api.showItemInFolder(filePath);
    },
    newWindow: () => void window.api.newWindow(),
    feedback: () => openModal({ kind: 'feedback' }),
    about: () => openModal({ kind: 'about' }),
    closeWindow: () => window.close(),
    undo: () => {
      editor.undo();
      focusEditor(editor);
    },
    redo: () => {
      editor.redo();
      focusEditor(editor);
    },
    togglePainter,
    find: () => openFind(false),
    link: openLinkModal,
    image: () => void insertImageFromDisk(),
    table: (rows, cols) => {
      insertTable(editor, rows, cols);
      focusEditor(editor);
    },
    pageBreak: () => {
      insertPageBreak(editor);
      focusEditor(editor);
    },
    horizontalRule: () => {
      insertHorizontalRule(editor);
      focusEditor(editor);
    },
    symbol: () => openModal({ kind: 'symbol' }),
    icon: () => openModal({ kind: 'icon' }),
    footnote: () => {
      insertFootnote(editor);
      focusEditor(editor);
    },
    citation: () => openModal({ kind: 'citation' }),
    toc: () => {
      insertToc(editor);
      focusEditor(editor);
    },
    clearFormatting,
    list: listAction,
    pageSetup: () => openModal({ kind: 'pageSetup' }),
    headerFooter: () => openModal({ kind: 'headerFooter' }),
    updateSettings,
    setPageView: on => setPrefs({ pageView: on }),
    toggleOutline: () => setPrefs(p => ({ showOutline: !p.showOutline })),
    zoom: setZoom,
    shortcuts: () => openModal({ kind: 'shortcuts' }),
    settings: () => openModal({ kind: 'settings' }),
    setTheme: t => setPrefs({ theme: t }),
  };

  // --- Theme styling ---
  const isCustom = theme === 'custom';
  const spec = themes[theme] ?? themes.light;
  const ct = prefs.customTheme;
  const shellStyle: React.CSSProperties = isCustom
    ? {
        backgroundImage: ct.backgroundImage ? `url(${ct.backgroundImage})` : 'none',
        backgroundColor: ct.background,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        color: ct.text,
      }
    : {};
  const toolbarStyle: React.CSSProperties = isCustom ? { backgroundColor: ct.toolbar } : {};

  const saveState = dirty
    ? lastBackup
      ? `Unsaved changes · backed up ${timeLabel(lastBackup)}`
      : 'Unsaved changes'
    : lastSaved
      ? `Saved ${timeLabel(lastSaved)}`
      : filePath
        ? 'All changes saved'
        : '';

  const renderModal = () => {
    if (!modal) return null;
    switch (modal.kind) {
      case 'templates':
        return <TemplateModal onApply={name => void applyTemplate(name)} onClose={closeModal} />;
      case 'pageSetup':
        return <PageSetupModal settings={settings} onApply={page => updateSettings(s => ({ ...s, page }))} onClose={closeModal} />;
      case 'headerFooter':
        return <HeaderFooterModal settings={settings} onApply={headerFooter => updateSettings(s => ({ ...s, headerFooter }))} onClose={closeModal} />;
      case 'settings':
        return (
          <SettingsModal
            prefs={prefs}
            onChange={patch => setPrefs(patch)}
            onClose={closeModal}
            onResetTips={() => {
              tutorials.resetAll();
              setPrefs({ showTips: true });
              toast('Tips will show again as you come across each feature.', { type: 'info' });
            }}
          />
        );
      case 'shortcuts':
        return <ShortcutsModal onClose={closeModal} />;
      case 'about':
        return <AboutModal onClose={closeModal} onWhatsNew={() => setModal({ kind: 'whatsNew' })} />;
      case 'feedback':
        return <FeedbackModal onClose={closeModal} />;
      case 'link':
        return (
          <LinkModal
            initialUrl={modal.url}
            initialText={modal.text}
            onInsert={(url, text) => {
              insertLink(editor, url, text);
              focusEditor(editor);
            }}
            onRemove={
              modal.url
                ? () => {
                    if (isLinkActive(editor)) unwrapLink(editor);
                    focusEditor(editor);
                  }
                : undefined
            }
            onClose={closeModal}
          />
        );
      case 'citation':
        return (
          <CitationModal
            onInsert={source => {
              Transforms.insertNodes(editor, { type: 'citation', children: [{ text: source }] } as CustomElement);
              Transforms.move(editor);
              focusEditor(editor);
            }}
            onClose={closeModal}
          />
        );
      case 'symbol':
        return (
          <SymbolModal
            onInsert={char => {
              focusEditor(editor);
              if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
              editor.insertText(char);
            }}
            onClose={closeModal}
          />
        );
      case 'icon':
        return (
          <IconModal
            onInsert={name => {
              if (!editor.selection) Transforms.select(editor, Editor.end(editor, []));
              insertIcon(editor, name);
              focusEditor(editor);
            }}
            onClose={closeModal}
          />
        );
      case 'recovery':
        return <RecoveryModal entries={modal.entries} onRestore={e => void restoreEntry(e)} onDiscard={e => void discardEntry(e)} onClose={closeModal} />;
      case 'whatsNew':
        return (
          <WhatsNewModal
            version={appVersion}
            onClose={closeModal}
            onShowTutorial={id => {
              const t = TUTORIALS.find(x => x.id === id);
              if (t) startTutorial(t);
            }}
          />
        );
      case 'saveChanges': {
        const { next, here, newWindow } = modal;
        return (
          <SaveChangesModal
            fileName={filePath ? filePath.split(/[\\/]/).pop() ?? 'Untitled' : 'Untitled'}
            next={next}
            onSave={async () => {
              // Stays open if the save is cancelled (e.g. the Save As dialog was closed).
              if (await save()) {
                closeModal();
                await here();
              }
            }}
            onDiscard={() => {
              closeModal();
              void here();
            }}
            onNewWindow={() => {
              closeModal();
              void newWindow();
            }}
            onCancel={closeModal}
          />
        );
      }
      case 'welcome':
        return <WelcomeModal onClose={closeModal} onTemplates={() => setModal({ kind: 'templates' })} />;
      default:
        return null;
    }
  };

  return (
    <Slate editor={editor} initialValue={initialValue} onChange={handleChange}>
      <ViewContext.Provider value={viewState}>
        <Toaster />
        <FastTooltip />
        <FloatingToolbar />
        <TableToolbar />
        <div
          className={`h-screen flex flex-col overflow-hidden ${isCustom ? '' : `${spec.background} ${spec.text}`}`}
          style={shellStyle}
        >
          <Ribbon
            tab={tab}
            onTab={setTab}
            actions={actions}
            settings={settings}
            fonts={fonts.all}
            popularFonts={fonts.popular}
            recent={recent}
            pandoc={pandoc}
            painterActive={!!painter}
            pageView={prefs.pageView}
            showOutline={prefs.showOutline}
            zoom={prefs.zoom}
            theme={prefs.theme}
            filePath={filePath}
            toolbarClassName={isCustom ? '' : spec.toolbar}
            toolbarStyle={toolbarStyle}
            windowTitle={`${dirty ? '• ' : ''}${filePath ? filePath.split(/[\\/]/).pop() : 'Untitled'} — Scribe`}
            themeKey={isCustom ? `custom|${ct.toolbar}|${ct.text}` : theme}
            rightSlot={
              <>
                <DonateButton />
                <TutorialsMenu
                  seen={tutorials.seen}
                  onStart={startTutorial}
                  onShowWhatsNew={() => openModal({ kind: 'whatsNew' })}
                  onShowShortcuts={() => openModal({ kind: 'shortcuts' })}
                />
                <button
                  data-tour="settings"
                  title={'Settings\nTheme, typing help and tips'}
                  aria-label="Settings"
                  onClick={() => openModal({ kind: 'settings' })}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Settings className="w-[18px] h-[18px]" />
                </button>
              </>
            }
          />
          <div className="flex-1 flex min-h-0">
            {prefs.showOutline && (
              <OutlineSidebar
                revision={revision}
                selectionBlock={selectionBlock}
                onClose={() => setPrefs({ showOutline: false })}
                className={isCustom ? '' : spec.toolbar}
                style={toolbarStyle}
              />
            )}
            <div className="flex-1 relative min-w-0">
              <FindBar
                open={find.open}
                showReplace={find.replace}
                focusToken={find.token}
                revision={revision}
                onClose={() => setFind(f => ({ ...f, open: false }))}
                onToggleReplace={() => setFind(f => ({ ...f, replace: !f.replace }))}
                onChange={setFindState}
              />
              <div ref={scrollRef} className="absolute inset-0 overflow-auto" data-scroll-container>
                <PageSurface
                  settings={settings}
                  pageView={prefs.pageView}
                  zoom={prefs.zoom}
                  revision={revision}
                  sheetClassName={isCustom ? '' : spec.editorBackground}
                  sheetStyle={isCustom ? { backgroundColor: ct.editorBackground } : undefined}
                  textClassName={`${isCustom ? '' : spec.editorText} ${painter ? 'scribe-painting' : ''}`}
                  textStyle={isCustom ? { color: ct.editorText } : undefined}
                  onPages={info => setPages(info.pages)}
                  onEditHeaderFooter={() => openModal({ kind: 'headerFooter' })}
                >
                  <Editable
                    className="scribe-doc"
                    placeholder="Start typing…"
                    renderElement={renderElement}
                    renderLeaf={renderLeaf}
                    decorate={decorate}
                    spellCheck
                    onKeyDown={onKeyDown}
                    onMouseUp={onEditorMouseUp}
                    aria-label="Document"
                    style={{ minHeight: '1.5em', fontFamily: `${DEFAULT_FONT_LABEL}, Carlito, 'Segoe UI', Arial, sans-serif` }}
                  />
                </PageSurface>
              </div>
            </div>
          </div>
          <StatusBar
            stats={stats}
            pages={pages}
            zoom={prefs.zoom}
            onZoom={setZoom}
            pageView={prefs.pageView}
            onTogglePageView={() => setPrefs(p => ({ pageView: !p.pageView }))}
            showOutline={prefs.showOutline}
            onToggleOutline={() => setPrefs(p => ({ showOutline: !p.showOutline }))}
            saveState={saveState}
            className={isCustom ? '' : spec.toolbar}
            style={toolbarStyle}
          />
        </div>
        {renderModal()}
        {activeTip && !modal && (
          <CoachMark
            tutorial={activeTip}
            onGotIt={() => {
              tutorials.markSeen(activeTip.id);
              setActiveTip(null);
            }}
            onHideAll={() => {
              tutorials.markSeen(activeTip.id);
              setActiveTip(null);
              setPrefs({ showTips: false });
              toast('Tips are off. You can turn them back on in Settings, or replay any tip from the 💡 menu.', { type: 'info', duration: 6000 });
            }}
          />
        )}
      </ViewContext.Provider>
    </Slate>
  );
};

export default App;
