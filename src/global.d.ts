import type { CustomElement } from './CustomTypes';
import type { DocSettings } from './shared/document';

export interface FileResult {
  success: boolean;
  error?: string;
  canceled?: boolean;
  filePath?: string;
  fileName?: string;
}

export interface DocumentPayload {
  content: CustomElement[] | unknown[];
  settings?: DocSettings;
}

export interface OpenResult extends FileResult {
  content?: unknown;
  fileType?: 'slate' | 'html-import';
  settings?: DocSettings;
}

export interface AppInfo {
  version: string;
  platform: string;
  arch: string;
  electron: string;
}

export interface UpdateStatus {
  status: 'checking' | 'none' | 'available' | 'downloaded' | 'error' | string;
  detail?: string;
}

export interface RecentFile {
  filePath: string;
  fileName: string;
  openedAt: number;
  exists: boolean;
}

export interface RecoveryEntry {
  id: string;
  savedAt: number;
  fileName: string;
  filePath: string | null;
  preview: string;
  words: number;
}

export type StartupAction = { type: 'open'; filePath: string } | { type: 'recover'; id: string };

export interface IElectronAPI {
  saveFile: (payload: DocumentPayload) => Promise<FileResult>;
  saveAsFile: (payload: DocumentPayload) => Promise<FileResult>;
  exportAs: (payload: DocumentPayload, ext: string) => Promise<FileResult>;
  pickFile: () => Promise<string | null>;
  openPath: (filePath: string) => Promise<OpenResult>;
  newDocument: () => Promise<FileResult>;
  newWindow: (action?: { openPath?: string; recoverId?: string }) => Promise<FileResult>;
  getStartupAction: () => Promise<StartupAction | null>;
  setDirty: (dirty: boolean) => Promise<FileResult>;
  /** Windows/Linux: tint the OS minimize/maximize/close buttons to match the theme. */
  setTitleBarColors: (colors: { symbolColor: string }) => Promise<FileResult>;
  exportPdf: (payload: DocumentPayload, options?: { reveal?: boolean }) => Promise<FileResult>;
  printDocument: (payload: DocumentPayload) => Promise<FileResult>;
  showItemInFolder: (filePath: string) => Promise<FileResult>;
  openImageDialog: () => Promise<string | null>;
  writeText: (text: string) => Promise<FileResult>;
  getPathForFile: (file: File) => string;

  getRecentFiles: () => Promise<RecentFile[]>;
  removeRecentFile: (filePath: string) => Promise<RecentFile[]>;
  clearRecentFiles: () => Promise<RecentFile[]>;

  autosave: (payload: DocumentPayload) => Promise<{ success: boolean; error?: string }>;
  getRecovery: () => Promise<RecoveryEntry[]>;
  restoreRecovery: (
    id: string
  ) => Promise<{ content: unknown[]; settings?: DocSettings; filePath: string | null } | null>;
  discardRecovery: (id: string) => Promise<FileResult>;

  openExternal: (url: string) => Promise<{ success: boolean }>;
  getAppInfo: () => Promise<AppInfo>;
  getCapabilities: () => Promise<{ pandoc: boolean }>;
  checkForUpdates: () => Promise<{ supported: boolean; reason?: string }>;
  restartToUpdate: () => Promise<{ success: boolean }>;
  onUpdateStatus: (callback: (data: UpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    api: IElectronAPI;
    /** Set by App: writes an immediate backup (used by the error screen). */
    __scribeEmergencyBackup?: () => Promise<boolean>;
    queryLocalFonts?: () => Promise<{ family: string; fullName: string; postscriptName: string; style: string }[]>;
  }
}
