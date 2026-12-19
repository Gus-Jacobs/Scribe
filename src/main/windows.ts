import { app, BrowserWindow, clipboard, dialog, Menu, MenuItemConstructorOptions, shell, WebContents } from 'electron';
import * as path from 'path';
import { deleteBackup } from './recovery';

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

/**
 * Multi-window document state. Each window edits one document; its file
 * path and unsaved flag live here, keyed by the window's webContents id
 * (stable across reloads).
 */

export interface WindowState {
  filePath: string | null;
  dirty: boolean;
  /** What the window should do once its page has loaded. */
  startupAction: StartupAction | null;
}

export type StartupAction =
  | { type: 'open'; filePath: string }
  | { type: 'recover'; id: string };

const states = new Map<number, WindowState>();

/**
 * On Windows and Linux the app draws its own themed title bar; the OS only
 * draws the minimize / maximize / close buttons on top of it (the overlay).
 * macOS keeps its native title bar.
 */
export const USE_TITLE_BAR_OVERLAY = process.platform !== 'darwin';
export const TITLE_BAR_HEIGHT = 32;

export const stateFor = (contents: WebContents): WindowState => {
  let state = states.get(contents.id);
  if (!state) {
    state = { filePath: null, dirty: false, startupAction: null };
    states.set(contents.id, state);
  }
  return state;
};

export const windowFor = (contents: WebContents): BrowserWindow | null => BrowserWindow.fromWebContents(contents);

export const updateTitle = (win: BrowserWindow | null): void => {
  if (!win || win.isDestroyed()) return;
  const state = stateFor(win.webContents);
  const name = state.filePath ? path.basename(state.filePath) : 'Untitled';
  win.setTitle(`${state.dirty ? '• ' : ''}${name} — Scribe`);
  win.setDocumentEdited(state.dirty);
  if (state.filePath) win.setRepresentedFilename(state.filePath);
};

const iconPath = (): string =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'icon-square.png')
    : path.resolve(__dirname, '../../assets/icon-square.png');

/** Right-click: spelling suggestions, add to dictionary, cut/copy/paste. */
const attachContextMenu = (win: BrowserWindow): void => {
  win.webContents.on('context-menu', (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];
    const contents = win.webContents;

    if (params.misspelledWord) {
      const suggestions = params.dictionarySuggestions.slice(0, 6);
      if (suggestions.length === 0) {
        items.push({ label: 'No spelling suggestions', enabled: false });
      } else {
        for (const word of suggestions) {
          items.push({ label: word, click: () => contents.replaceMisspelling(word) });
        }
      }
      items.push({ type: 'separator' });
      items.push({
        label: `Add “${params.misspelledWord}” to dictionary`,
        click: () => contents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
      });
      items.push({ type: 'separator' });
    }

    if (params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
      items.push({ label: 'Open link in browser', click: () => shell.openExternal(params.linkURL) });
      items.push({ label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) });
      items.push({ type: 'separator' });
    }

    if (params.isEditable) {
      items.push(
        { label: 'Cut', role: 'cut', enabled: params.editFlags.canCut && params.selectionText.length > 0 },
        { label: 'Copy', role: 'copy', enabled: params.editFlags.canCopy && params.selectionText.length > 0 },
        { label: 'Paste', role: 'paste', enabled: params.editFlags.canPaste },
        { label: 'Paste as plain text', role: 'pasteAndMatchStyle', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: 'Select All', role: 'selectAll' }
      );
    } else if (params.selectionText.trim()) {
      items.push({ label: 'Copy', role: 'copy' });
    }

    if (items.length > 0) Menu.buildFromTemplate(items).popup({ window: win });
  });
};

/** Keep the app on its own page: links open in the browser, drops never navigate. */
const lockNavigation = (win: BrowserWindow): void => {
  const contents = win.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (url === contents.getURL()) return; // reload
    event.preventDefault();
    if (/^https?:\/\//i.test(url) && !url.startsWith('http://localhost')) shell.openExternal(url);
  });
};

export const createWindow = (startupAction: StartupAction | null = null): BrowserWindow => {
  const focused = BrowserWindow.getFocusedWindow();
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 760,
    minHeight: 480,
    title: 'Untitled — Scribe',
    icon: iconPath(),
    // Hide the OS menu bar (File/Edit/Help) — it duplicated Scribe's own ribbon.
    autoHideMenuBar: true,
    show: false,
    ...(USE_TITLE_BAR_OVERLAY
      ? {
          titleBarStyle: 'hidden' as const,
          // Transparent, so the page's themed title strip shows through; the
          // renderer sets the button (symbol) color to match each theme.
          titleBarOverlay: { color: '#00000000', symbolColor: '#1f2937', height: TITLE_BAR_HEIGHT },
        }
      : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
    },
  });
  const contents = win.webContents;
  const id = contents.id;
  stateFor(contents).startupAction = startupAction;

  win.setMenuBarVisibility(false);
  if (focused && !focused.isDestroyed() && !focused.isMaximized()) {
    // Cascade additional windows so they don't stack exactly on top.
    const [x, y] = focused.getPosition();
    win.setPosition(x + 32, y + 32);
  } else {
    win.maximize();
  }
  win.once('ready-to-show', () => win.show());
  // Automated tests: the page skips welcome screens and tips.
  if (process.env.SCRIBE_E2E) contents.setUserAgent(`${contents.getUserAgent()} ScribeE2E`);
  win.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);

  attachContextMenu(win);
  lockNavigation(win);

  // Never lose work silently: closing with unsaved changes asks first.
  win.on('close', event => {
    const state = states.get(id);
    if (!state?.dirty || process.env.SCRIBE_E2E_NO_CLOSE_PROMPT) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Discard Changes', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: `Save changes to ${state.filePath ? path.basename(state.filePath) : 'Untitled'}?`,
      detail: 'Your changes will be lost if you close without saving.',
    });
    if (choice === 1) event.preventDefault();
  });

  win.on('closed', () => {
    // A deliberate close (saved or discarded) needs no recovery copy.
    deleteBackup(id);
    states.delete(id);
  });

  // A crashed page reloads; its autosave backup is offered back on load.
  // The title is "<document> — Scribe", set by updateTitle; don't let the page's <title> replace it.
  win.on('page-title-updated', event => event.preventDefault());
  updateTitle(win);
  contents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[scribe] preload failed (${preloadPath}):`, error);
  });
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error('Renderer process gone:', details);
    if (!win.isDestroyed()) win.reload();
  });

  return win;
};
