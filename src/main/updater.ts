import { app, autoUpdater, BrowserWindow } from 'electron';

// --- Auto-update ---------------------------------------------------------
// Uses Electron's built-in Squirrel updater pointed at the free
// update.electronjs.org service. It serves signed macOS/Windows builds from
// the public GitHub Releases, so updates land automatically on launch once a
// release is published (see forge.config GitHub publisher).
const UPDATE_REPO = 'Gus-Jacobs/Scribe';

let updaterReady = false;

const broadcast = (status: string, detail?: string): void => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('update-status', { status, detail });
  }
};

export const setupAutoUpdates = (): void => {
  // Squirrel updater only works in a packaged, code-signed build with a feed.
  if (!app.isPackaged || !UPDATE_REPO || process.env.SCRIBE_E2E) return;
  try {
    const feedUrl = `https://update.electronjs.org/${UPDATE_REPO}/${process.platform}-${process.arch}/${app.getVersion()}`;
    autoUpdater.setFeedURL({ url: feedUrl });
    updaterReady = true;

    autoUpdater.on('checking-for-update', () => broadcast('checking'));
    autoUpdater.on('update-not-available', () => broadcast('none'));
    autoUpdater.on('update-available', () => broadcast('available'));
    autoUpdater.on('update-downloaded', (_e, _notes, name) => broadcast('downloaded', name));
    autoUpdater.on('error', err => {
      console.error('autoUpdater error:', err);
      broadcast('error', err.message);
    });

    // Check on boot, then every 6 hours while running.
    autoUpdater.checkForUpdates();
    setInterval(() => autoUpdater.checkForUpdates(), 6 * 60 * 60 * 1000);
  } catch (error) {
    console.error('Failed to initialize auto-updates:', error);
  }
};

export const checkForUpdates = (): { supported: boolean; reason?: string } => {
  if (!app.isPackaged) return { supported: false, reason: 'dev' };
  if (!updaterReady) return { supported: false, reason: 'unconfigured' };
  try {
    autoUpdater.checkForUpdates();
    return { supported: true };
  } catch (error) {
    return { supported: false, reason: (error as Error).message };
  }
};

export const restartToUpdate = (): void => {
  if (updaterReady) autoUpdater.quitAndInstall();
};
