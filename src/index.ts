import { app, BrowserWindow, clipboard, dialog, ipcMain, IpcMainInvokeEvent, Menu, session, shell } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

import {
  DocumentPayload,
  RESAVABLE_EXTENSIONS,
  isOpenablePath,
  openFilters,
  printableHtml,
  readDocument,
  saveFilters,
  writeDocument,
} from './main/documentIO';
import { PANDOC_EXTENSIONS } from './main/documentIO';
import { detectPandoc, PANDOC_MISSING_MESSAGE } from './main/pandoc';
import { addRecent, clearRecent, listRecent, removeRecent } from './main/recent';
import { deleteBackup, discardBackup, listRecoverable, takeBackup, writeBackup } from './main/recovery';
import { handleSquirrelEvent } from './main/squirrel';
import { checkForUpdates, restartToUpdate, setupAutoUpdates } from './main/updater';
import { createWindow, StartupAction, stateFor, TITLE_BAR_HEIGHT, updateTitle, USE_TITLE_BAR_OVERLAY, windowFor } from './main/windows';

/**
 * Main process entry: app lifecycle and the IPC surface exposed (via
 * preload.ts) to the renderer. Each window edits one document; see
 * main/windows.ts for per-window state.
 */

// Automated tests run against a throwaway profile, never the user's real one.
if (process.env.SCRIBE_E2E_USER_DATA) app.setPath('userData', process.env.SCRIBE_E2E_USER_DATA);

if (handleSquirrelEvent()) {
  // Installer/uninstaller event: shortcuts + file types handled, app quits.
} else {
  start();
}

interface FileResult {
  success: boolean;
  error?: string;
  filePath?: string;
  fileName?: string;
  canceled?: boolean;
}

function start(): void {
  // One Scribe process: double-clicking another document opens it in a new
  // window of the running app instead of starting a second copy.
  if (!process.env.SCRIBE_E2E && !app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  /** Document paths passed on the command line (file association / "Open with"). */
  const filesFromArgv = (argv: string[]): string[] =>
    argv
      .slice(1)
      .filter(arg => !arg.startsWith('-') && arg !== '.' && isOpenablePath(arg))
      .map(arg => path.resolve(arg))
      .filter(p => fs.existsSync(p));

  const openPathsInWindows = (paths: string[]): void => {
    for (const filePath of paths) createWindow({ type: 'open', filePath });
  };

  // macOS delivers "open this file" as an event, possibly before ready.
  const pendingMacOpens: string[] = [];
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (app.isReady()) openPathsInWindows([filePath]);
    else pendingMacOpens.push(filePath);
  });

  app.on('second-instance', (_event, argv) => {
    const files = filesFromArgv(argv);
    if (files.length > 0) {
      openPathsInWindows(files);
      return;
    }
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    } else {
      createWindow();
    }
  });

  const pandocReady = detectPandoc();

  // ---------------------------------------------------------------------
  // IPC
  // ---------------------------------------------------------------------
  const isPayload = (value: unknown): value is DocumentPayload =>
    !!value && typeof value === 'object' && Array.isArray((value as DocumentPayload).content);

  const finishSave = (event: IpcMainInvokeEvent, filePath: string): FileResult => {
    const state = stateFor(event.sender);
    state.filePath = RESAVABLE_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ? filePath : state.filePath;
    state.dirty = false;
    updateTitle(windowFor(event.sender));
    addRecent(filePath);
    // Saved work no longer needs its crash backup.
    deleteBackup(event.sender.id);
    return { success: true, filePath, fileName: path.basename(filePath) };
  };

  const pandocError = async (filePath: string): Promise<string | null> =>
    PANDOC_EXTENSIONS.has(path.extname(filePath).toLowerCase()) && !(await pandocReady) ? PANDOC_MISSING_MESSAGE : null;

  const handleSave = async (event: IpcMainInvokeEvent, payload: unknown, forceDialog: boolean): Promise<FileResult> => {
    try {
      if (!isPayload(payload)) throw new Error('Nothing to save.');
      const state = stateFor(event.sender);
      let filePath = state.filePath;
      if (forceDialog || !filePath) {
        const result = await dialog.showSaveDialog(windowFor(event.sender)!, {
          title: forceDialog ? 'Save As' : 'Save Document',
          defaultPath: filePath ?? 'Untitled.scribe',
          filters: saveFilters(!!(await pandocReady)),
        });
        if (result.canceled || !result.filePath) return { success: false, canceled: true };
        filePath = result.filePath;
      }
      const missing = await pandocError(filePath);
      if (missing) throw new Error(missing);
      await writeDocument(filePath, payload);
      return finishSave(event, filePath);
    } catch (error) {
      console.error('Save error:', error);
      return { success: false, error: (error as Error).message };
    }
  };

  ipcMain.handle('save-file', (event, payload) => handleSave(event, payload, false));
  ipcMain.handle('save-as-file', (event, payload) => handleSave(event, payload, true));

  /** Export a copy in a chosen format without changing the open document's file. */
  ipcMain.handle('export-as', async (event, payload: unknown, ext: string): Promise<FileResult> => {
    try {
      if (!isPayload(payload)) throw new Error('Nothing to export.');
      const extension = String(ext).replace(/^\./, '').toLowerCase();
      const filter = saveFilters(true).find(f => f.extensions.includes(extension));
      if (!filter) throw new Error(`Unknown export format: ${ext}`);
      const state = stateFor(event.sender);
      const base = state.filePath ? state.filePath.replace(/\.[^.\\/]+$/, '') : 'Untitled';
      const result = await dialog.showSaveDialog(windowFor(event.sender)!, {
        title: `Export as ${filter.name}`,
        defaultPath: `${base}.${extension}`,
        filters: [filter],
      });
      if (result.canceled || !result.filePath) return { success: false, canceled: true };
      const missing = await pandocError(result.filePath);
      if (missing) throw new Error(missing);
      await writeDocument(result.filePath, payload);
      addRecent(result.filePath);
      return { success: true, filePath: result.filePath, fileName: path.basename(result.filePath) };
    } catch (error) {
      console.error('Export error:', error);
      return { success: false, error: (error as Error).message };
    }
  });

  // --- Open ---
  ipcMain.handle('pick-file', async event => {
    const { canceled, filePaths } = await dialog.showOpenDialog(windowFor(event.sender)!, {
      title: 'Open Document',
      properties: ['openFile'],
      filters: openFilters(!!(await pandocReady)),
    });
    return canceled || filePaths.length === 0 ? null : filePaths[0];
  });

  ipcMain.handle('open-path', async (event, filePath: unknown) => {
    try {
      if (typeof filePath !== 'string' || !filePath) throw new Error('No file given.');
      if (!fs.existsSync(filePath)) {
        removeRecent(filePath);
        throw new Error(`“${path.basename(filePath)}” could not be found. It may have been moved or deleted.`);
      }
      const missing = await pandocError(filePath);
      if (missing) throw new Error(missing);
      const loaded = await readDocument(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const state = stateFor(event.sender);
      state.filePath = RESAVABLE_EXTENSIONS.has(ext) ? filePath : null;
      state.dirty = false;
      // The window's previous document was saved or deliberately discarded.
      deleteBackup(event.sender.id);
      updateTitle(windowFor(event.sender));
      addRecent(filePath);
      return { success: true, ...loaded, filePath, fileName: path.basename(filePath) };
    } catch (error) {
      console.error('Open error:', error);
      return { success: false, error: (error as Error).message };
    }
  });

  ipcMain.handle('new-document', event => {
    const state = stateFor(event.sender);
    state.filePath = null;
    state.dirty = false;
    deleteBackup(event.sender.id);
    updateTitle(windowFor(event.sender));
    return { success: true };
  });

  ipcMain.handle('new-window', (_event, action: unknown) => {
    const a = action as { openPath?: unknown; recoverId?: unknown } | null;
    let startup: StartupAction | null = null;
    if (a && typeof a.openPath === 'string') startup = { type: 'open', filePath: a.openPath };
    else if (a && typeof a.recoverId === 'string') startup = { type: 'recover', id: a.recoverId };
    createWindow(startup);
    return { success: true };
  });

  ipcMain.handle('get-startup-action', event => {
    const state = stateFor(event.sender);
    const action = state.startupAction;
    state.startupAction = null;
    return action;
  });

  // --- Dirty tracking (window title, macOS edited dot, close prompt) ---
  ipcMain.handle('set-dirty', (event, dirty: unknown) => {
    const state = stateFor(event.sender);
    if (state.dirty !== !!dirty) {
      state.dirty = !!dirty;
      updateTitle(windowFor(event.sender));
    }
    return { success: true };
  });

  // --- Themed title bar (Windows/Linux): tint the OS window buttons ---------
  ipcMain.handle('set-title-bar-colors', (event, colors: unknown) => {
    const win = windowFor(event.sender);
    if (!USE_TITLE_BAR_OVERLAY || !win || win.isDestroyed()) return { success: false };
    const c = colors as { symbolColor?: unknown } | null;
    const symbolColor = typeof c?.symbolColor === 'string' && /^#[0-9a-f]{6}$/i.test(c.symbolColor) ? c.symbolColor : null;
    if (!symbolColor) return { success: false };
    try {
      win.setTitleBarOverlay({ color: '#00000000', symbolColor, height: TITLE_BAR_HEIGHT });
      return { success: true };
    } catch {
      return { success: false };
    }
  });

  // --- PDF export + printing --------------------------------------------
  // The document is rendered in a hidden window so output is clean (no
  // toolbar, no theme colors) and honors page size, margins, header/footer.
  const withPrintWindow = async <T>(payload: DocumentPayload, title: string, fn: (win: BrowserWindow) => Promise<T>) => {
    const tempPath = path.join(app.getPath('temp'), `scribe-print-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
    fs.writeFileSync(tempPath, printableHtml(payload, title), 'utf-8');
    const printWindow = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, javascript: false },
    });
    try {
      await printWindow.loadFile(tempPath);
      return await fn(printWindow);
    } finally {
      if (!printWindow.isDestroyed()) printWindow.destroy();
      try { fs.unlinkSync(tempPath); } catch { /* already gone */ }
    }
  };

  ipcMain.handle('export-pdf', async (event, payload: unknown, options: unknown) => {
    try {
      if (!isPayload(payload)) throw new Error('Nothing to export.');
      const state = stateFor(event.sender);
      const { canceled, filePath } = await dialog.showSaveDialog(windowFor(event.sender)!, {
        title: 'Export to PDF',
        defaultPath: state.filePath ? state.filePath.replace(/\.[^.\\/]+$/, '.pdf') : 'Untitled.pdf',
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
      });
      if (canceled || !filePath) return { success: false, canceled: true };

      const pdf = await withPrintWindow(payload, path.basename(filePath, '.pdf'), win =>
        win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
      );
      fs.writeFileSync(filePath, pdf);
      addRecent(filePath);
      if ((options as { reveal?: boolean } | null)?.reveal) shell.showItemInFolder(filePath);
      return { success: true, filePath, fileName: path.basename(filePath) };
    } catch (error) {
      console.error('PDF export error:', error);
      return { success: false, error: (error as Error).message };
    }
  });

  ipcMain.handle('print-document', async (event, payload: unknown) => {
    try {
      if (!isPayload(payload)) throw new Error('Nothing to print.');
      const state = stateFor(event.sender);
      const title = state.filePath ? path.basename(state.filePath, path.extname(state.filePath)) : 'Untitled';
      await withPrintWindow(
        payload,
        title,
        win =>
          new Promise<void>((resolve, reject) => {
            win.webContents.print({ printBackground: true }, (success, reason) => {
              if (success || reason === 'cancelled' || reason === 'Print job canceled') resolve();
              else reject(new Error(reason || 'Printing failed.'));
            });
          })
      );
      return { success: true };
    } catch (error) {
      console.error('Print error:', error);
      return { success: false, error: (error as Error).message };
    }
  });

  ipcMain.handle('show-item-in-folder', (_event, filePath: unknown) => {
    if (typeof filePath === 'string' && fs.existsSync(filePath)) shell.showItemInFolder(filePath);
    return { success: true };
  });

  // --- Image picker (returns a base64 data URI for safe embedding) ---
  const IMAGE_MIME: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
  };

  ipcMain.handle('open-image-dialog', async event => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(windowFor(event.sender)!, {
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'] }],
      });
      if (canceled || filePaths.length === 0) return null;
      const filePath = filePaths[0];
      const mime = IMAGE_MIME[path.extname(filePath).toLowerCase()] ?? 'image/png';
      return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
    } catch (error) {
      console.error('Image dialog error:', error);
      return null;
    }
  });

  ipcMain.handle('write-clipboard-text', (_event, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text);
    return { success: true };
  });

  // --- External links (donation, Pandoc download, help) ---
  ipcMain.handle('open-external', (_event, url: string) => {
    // Web and email links only (never file:, javascript: and the like).
    if (typeof url === 'string' && /^(https?:\/\/|mailto:)/i.test(url)) {
      shell.openExternal(url);
      return { success: true };
    }
    return { success: false };
  });

  // --- App info + capabilities ---
  ipcMain.handle('get-app-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron,
  }));

  ipcMain.handle('get-capabilities', async () => ({ pandoc: !!(await pandocReady) }));

  // --- Recent files ---
  ipcMain.handle('get-recent-files', () => listRecent());
  ipcMain.handle('remove-recent-file', (_event, filePath: unknown) => {
    if (typeof filePath === 'string') removeRecent(filePath);
    return listRecent();
  });
  ipcMain.handle('clear-recent-files', () => {
    clearRecent();
    return [];
  });

  // --- Autosave + crash recovery ---
  ipcMain.handle('autosave', (event, payload: unknown) => {
    try {
      if (!isPayload(payload)) return { success: false };
      writeBackup(event.sender.id, payload, stateFor(event.sender).filePath);
      return { success: true };
    } catch (error) {
      console.error('Autosave failed:', error);
      return { success: false, error: (error as Error).message };
    }
  });

  ipcMain.handle('get-recovery', event => listRecoverable(event.sender.id));

  ipcMain.handle('restore-recovery', (event, id: unknown) => {
    if (typeof id !== 'string') return null;
    const data = takeBackup(id, event.sender.id);
    if (!data) return null;
    const state = stateFor(event.sender);
    state.filePath = data.filePath && fs.existsSync(path.dirname(data.filePath)) ? data.filePath : null;
    state.dirty = true;
    updateTitle(windowFor(event.sender));
    return { content: data.content, settings: data.settings, filePath: state.filePath };
  });

  ipcMain.handle('discard-recovery', (_event, id: unknown) => {
    if (typeof id === 'string') discardBackup(id);
    return { success: true };
  });

  // --- Updates ---
  ipcMain.handle('check-for-updates', () => checkForUpdates());
  ipcMain.handle('restart-to-update', () => {
    restartToUpdate();
    return { success: true };
  });

  // ---------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------
  app.on('ready', () => {
    // Drop the default application menu entirely (File/Edit/View/Window/Help).
    Menu.setApplicationMenu(null);

    // Only grant what Scribe uses: installed-font access (font list) and
    // clipboard. Camera, mic, location, notifications etc. are refused.
    const allowed = new Set(['local-fonts', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)));
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

    // Strict CSP for the shipped app. In dev the webpack plugin's permissive
    // devContentSecurityPolicy applies instead (so HMR's websocket isn't blocked).
    if (app.isPackaged) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            // connect-src allows the contact form (Formspree) and the update feed.
            'Content-Security-Policy': [
              "default-src 'self'; " +
                "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
                "style-src 'self' 'unsafe-inline'; " +
                "img-src 'self' data: blob:; " +
                "font-src 'self' data:; " +
                "connect-src 'self' https://formspree.io https://update.electronjs.org",
            ],
          },
        });
      });
    }

    const files = [...filesFromArgv(process.argv), ...pendingMacOpens];
    if (files.length > 0) openPathsInWindows(files);
    else createWindow();
    setupAutoUpdates();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
