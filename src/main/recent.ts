import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

/** "Open Recent": the last 10 documents opened or saved. */

const MAX_RECENT = 10;

export interface RecentFile {
  filePath: string;
  fileName: string;
  openedAt: number;
  exists: boolean;
}

const storePath = (): string => path.join(app.getPath('userData'), 'recent-files.json');

const load = (): { filePath: string; openedAt: number }[] => {
  try {
    const data = JSON.parse(fs.readFileSync(storePath(), 'utf-8'));
    return Array.isArray(data)
      ? data.filter(e => e && typeof e.filePath === 'string' && typeof e.openedAt === 'number')
      : [];
  } catch {
    return [];
  }
};

const store = (list: { filePath: string; openedAt: number }[]): void => {
  try {
    fs.writeFileSync(storePath(), JSON.stringify(list.slice(0, MAX_RECENT), null, 2));
  } catch (error) {
    console.error('Could not save recent files:', error);
  }
};

const samePath = (a: string, b: string): boolean =>
  process.platform === 'win32' || process.platform === 'darwin' ? a.toLowerCase() === b.toLowerCase() : a === b;

export const addRecent = (filePath: string): void => {
  const list = load().filter(e => !samePath(e.filePath, filePath));
  list.unshift({ filePath, openedAt: Date.now() });
  store(list);
  try {
    app.addRecentDocument(filePath); // Windows jump list / macOS Dock menu
  } catch {
    /* not supported on this platform */
  }
};

export const listRecent = (): RecentFile[] =>
  load().map(e => ({
    filePath: e.filePath,
    fileName: path.basename(e.filePath),
    openedAt: e.openedAt,
    exists: fs.existsSync(e.filePath),
  }));

export const removeRecent = (filePath: string): void => {
  store(load().filter(e => !samePath(e.filePath, filePath)));
};

export const clearRecent = (): void => {
  store([]);
  try {
    app.clearRecentDocuments();
  } catch {
    /* not supported */
  }
};
