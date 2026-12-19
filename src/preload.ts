import { contextBridge, ipcRenderer, webUtils } from 'electron';

// The single, security-boundary-respecting bridge between the renderer and
// the main process. The renderer never touches Node APIs directly.
// Payloads are { content, settings } — see src/shared/document.ts.
contextBridge.exposeInMainWorld('api', {
  // Documents
  saveFile: (payload: unknown) => ipcRenderer.invoke('save-file', payload),
  saveAsFile: (payload: unknown) => ipcRenderer.invoke('save-as-file', payload),
  exportAs: (payload: unknown, ext: string) => ipcRenderer.invoke('export-as', payload, ext),
  pickFile: () => ipcRenderer.invoke('pick-file'),
  openPath: (filePath: string) => ipcRenderer.invoke('open-path', filePath),
  newDocument: () => ipcRenderer.invoke('new-document'),
  newWindow: (action?: { openPath?: string; recoverId?: string }) => ipcRenderer.invoke('new-window', action ?? null),
  getStartupAction: () => ipcRenderer.invoke('get-startup-action'),
  setDirty: (dirty: boolean) => ipcRenderer.invoke('set-dirty', dirty),
  setTitleBarColors: (colors: { symbolColor: string }) => ipcRenderer.invoke('set-title-bar-colors', colors),
  exportPdf: (payload: unknown, options?: { reveal?: boolean }) => ipcRenderer.invoke('export-pdf', payload, options ?? {}),
  printDocument: (payload: unknown) => ipcRenderer.invoke('print-document', payload),
  showItemInFolder: (filePath: string) => ipcRenderer.invoke('show-item-in-folder', filePath),
  openImageDialog: () => ipcRenderer.invoke('open-image-dialog'),
  writeText: (text: string) => ipcRenderer.invoke('write-clipboard-text', text),
  /** Real path of a dragged-in file (File.path was removed in Electron 32). */
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },

  // Recent files
  getRecentFiles: () => ipcRenderer.invoke('get-recent-files'),
  removeRecentFile: (filePath: string) => ipcRenderer.invoke('remove-recent-file', filePath),
  clearRecentFiles: () => ipcRenderer.invoke('clear-recent-files'),

  // Autosave + recovery
  autosave: (payload: unknown) => ipcRenderer.invoke('autosave', payload),
  getRecovery: () => ipcRenderer.invoke('get-recovery'),
  restoreRecovery: (id: string) => ipcRenderer.invoke('restore-recovery', id),
  discardRecovery: (id: string) => ipcRenderer.invoke('discard-recovery', id),

  // App + updates
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),
  getAppInfo: () => ipcRenderer.invoke('get-app-info'),
  getCapabilities: () => ipcRenderer.invoke('get-capabilities'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  restartToUpdate: () => ipcRenderer.invoke('restart-to-update'),
  onUpdateStatus: (callback: (data: { status: string; detail?: string }) => void) => {
    const listener = (_event: unknown, data: { status: string; detail?: string }) => callback(data);
    ipcRenderer.on('update-status', listener);
    // Return an unsubscribe so the renderer can clean up.
    return () => ipcRenderer.removeListener('update-status', listener);
  },
});
