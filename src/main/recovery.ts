import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import type { DocumentPayload } from './documentIO';

/**
 * Autosave + crash recovery.
 *
 * Every window periodically writes a backup of its unsaved document to
 * <userData>/recovery/<run>-<windowId>.json. A clean close (saved, or the user
 * chose "Discard") deletes it. Anything left behind belongs to a session that
 * crashed or was killed, and is offered back on the next launch. A window
 * that reloads after a renderer crash also gets its own backup back.
 */

export interface RecoveryEntry {
  id: string;
  savedAt: number;
  fileName: string;
  filePath: string | null;
  preview: string;
  words: number;
}

interface RecoveryFile extends DocumentPayload {
  savedAt: number;
  filePath: string | null;
}

/** Unique per app run, so this run's files are never mistaken for leftovers. */
const RUN_ID = `${Date.now().toString(36)}${process.pid.toString(36)}`;

const dir = (): string => path.join(app.getPath('userData'), 'recovery');

const ensureDir = (): void => {
  fs.mkdirSync(dir(), { recursive: true });
};

const ownName = (windowId: number): string => `${RUN_ID}-${windowId}.json`;

const isSafeId = (id: string): boolean => /^[a-z0-9]+-\d+\.json$/i.test(id);

/** Leftovers from earlier runs that a window has already taken on. */
const claimed = new Set<string>();

const plain = (nodes: unknown): string => {
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as { text?: string; children?: unknown[] };
    if (typeof n.text === 'string') parts.push(n.text);
    if (Array.isArray(n.children)) {
      n.children.forEach(walk);
      parts.push(' ');
    }
  };
  if (Array.isArray(nodes)) nodes.forEach(walk);
  return parts.join('').replace(/\s+/g, ' ').trim();
};

export const writeBackup = (windowId: number, payload: DocumentPayload, filePath: string | null): void => {
  ensureDir();
  const data: RecoveryFile = { ...payload, filePath, savedAt: Date.now() };
  const target = path.join(dir(), ownName(windowId));
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data));
  fs.renameSync(temp, target);
};

export const deleteBackup = (windowId: number): void => {
  try {
    fs.unlinkSync(path.join(dir(), ownName(windowId)));
  } catch {
    /* nothing to delete */
  }
};

const readEntry = (id: string): RecoveryFile | null => {
  if (!isSafeId(id)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir(), id), 'utf-8')) as RecoveryFile;
    return Array.isArray(data.content) ? data : null;
  } catch {
    return null;
  }
};

/** Backups this window may offer: its own (after a reload) + unclaimed leftovers. */
export const listRecoverable = (windowId: number): RecoveryEntry[] => {
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir()).filter(isSafeId);
  } catch {
    return [];
  }
  const own = ownName(windowId);
  const entries: RecoveryEntry[] = [];
  for (const name of names) {
    const fromEarlierRun = !name.startsWith(`${RUN_ID}-`);
    if (name !== own && (!fromEarlierRun || claimed.has(name))) continue;
    const data = readEntry(name);
    if (!data) continue;
    const text = plain(data.content);
    if (text === '' && !data.filePath) {
      // An empty, never-saved document is not worth offering.
      try { fs.unlinkSync(path.join(dir(), name)); } catch { /* ignore */ }
      continue;
    }
    if (fromEarlierRun) claimed.add(name);
    entries.push({
      id: name,
      savedAt: data.savedAt,
      filePath: data.filePath ?? null,
      fileName: data.filePath ? path.basename(data.filePath) : 'Untitled document',
      preview: text.slice(0, 140),
      words: (text.match(/\S+/g) ?? []).length,
    });
  }
  return entries.sort((a, b) => b.savedAt - a.savedAt);
};

/** Load a backup and remove it (the restoring window will autosave its own copy). */
export const takeBackup = (id: string, windowId: number): RecoveryFile | null => {
  const data = readEntry(id);
  if (!data) return null;
  if (id !== ownName(windowId)) discardBackup(id);
  return data;
};

export const discardBackup = (id: string): void => {
  if (!isSafeId(id)) return;
  claimed.delete(id);
  try {
    fs.unlinkSync(path.join(dir(), id));
  } catch {
    /* already gone */
  }
};

/** Leftovers that were offered but neither restored nor discarded stay for next time. */
export const releaseClaims = (): void => claimed.clear();
