import { app } from 'electron';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Windows (Squirrel) installer events. Squirrel runs the app with
 * --squirrel-install / --squirrel-updated / --squirrel-uninstall; we create or
 * remove shortcuts, register file associations, then quit immediately.
 *
 * File types are registered per-user (HKCU, no admin rights needed):
 *   .scribe -> Scribe owns it (double-click opens Scribe)
 *   .docx .md .txt .rtf .odt -> Scribe is added to "Open with" only; the
 *   user's existing default app is left alone.
 */

const PROG_ID = 'Scribe.Document';
const OPEN_WITH_EXTENSIONS = ['.docx', '.md', '.txt', '.rtf', '.odt', '.html'];

const run = (command: string, args: string[]): Promise<void> =>
  new Promise(resolve => {
    try {
      const child = spawn(command, args, { detached: true, windowsHide: true, stdio: 'ignore' });
      child.on('error', () => resolve());
      child.on('close', () => resolve());
    } catch {
      resolve();
    }
  });

const reg = (args: string[]): Promise<void> => run('reg.exe', args);

/** Squirrel's stable launcher (outside the versioned app-x.y.z folder). */
const launcherPath = (): string => {
  const stub = path.resolve(path.dirname(process.execPath), '..', path.basename(process.execPath));
  return fs.existsSync(stub) ? stub : process.execPath;
};

const registerFileTypes = async (): Promise<void> => {
  const exe = launcherPath();
  const classes = 'HKCU\\Software\\Classes';
  const command = `"${exe}" "%1"`;
  await reg(['add', `${classes}\\${PROG_ID}`, '/ve', '/d', 'Scribe Document', '/f']);
  await reg(['add', `${classes}\\${PROG_ID}\\DefaultIcon`, '/ve', '/d', `"${exe}",0`, '/f']);
  await reg(['add', `${classes}\\${PROG_ID}\\shell\\open\\command`, '/ve', '/d', command, '/f']);
  await reg(['add', `${classes}\\.scribe`, '/ve', '/d', PROG_ID, '/f']);
  await reg(['add', `${classes}\\.scribe\\OpenWithProgids`, '/v', PROG_ID, '/t', 'REG_NONE', '/f']);
  for (const ext of OPEN_WITH_EXTENSIONS) {
    await reg(['add', `${classes}\\${ext}\\OpenWithProgids`, '/v', PROG_ID, '/t', 'REG_NONE', '/f']);
  }
  const appKey = `${classes}\\Applications\\${path.basename(exe)}`;
  await reg(['add', `${appKey}\\shell\\open\\command`, '/ve', '/d', command, '/f']);
  for (const ext of ['.scribe', ...OPEN_WITH_EXTENSIONS]) {
    await reg(['add', `${appKey}\\SupportedTypes`, '/v', ext, '/t', 'REG_SZ', '/d', '', '/f']);
  }
};

const unregisterFileTypes = async (): Promise<void> => {
  const classes = 'HKCU\\Software\\Classes';
  await reg(['delete', `${classes}\\${PROG_ID}`, '/f']);
  await reg(['delete', `${classes}\\.scribe`, '/f']);
  for (const ext of OPEN_WITH_EXTENSIONS) {
    await reg(['delete', `${classes}\\${ext}\\OpenWithProgids`, '/v', PROG_ID, '/f']);
  }
  await reg(['delete', `${classes}\\Applications\\${path.basename(launcherPath())}`, '/f']);
};

/** Returns true when this launch was a Squirrel event (the app must quit). */
export const handleSquirrelEvent = (): boolean => {
  if (process.platform !== 'win32') return false;
  const event = process.argv[1];
  if (!event || !event.startsWith('--squirrel-')) return false;

  const updateExe = path.resolve(path.dirname(process.execPath), '..', 'Update.exe');
  const exeName = path.basename(process.execPath);
  const finish = () => setTimeout(() => app.quit(), 500);

  switch (event) {
    case '--squirrel-install':
    case '--squirrel-updated':
      Promise.all([run(updateExe, [`--createShortcut=${exeName}`]), registerFileTypes()]).finally(finish);
      return true;
    case '--squirrel-uninstall':
      Promise.all([run(updateExe, [`--removeShortcut=${exeName}`]), unregisterFileTypes()]).finally(finish);
      return true;
    case '--squirrel-obsolete':
      app.quit();
      return true;
    default:
      // --squirrel-firstrun: a normal first launch right after install.
      return false;
  }
};
