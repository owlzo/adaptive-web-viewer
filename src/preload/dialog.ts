// src/preload/dialog.ts — 原生对话框专用 preload（ShortcutDialog / BookmarkDialog）
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('dialogAPI', {
  getCurrentShortcut: () => ipcRenderer.invoke('dialog-get-current-shortcut'),
  setShortcut: (hide: string, immersive: string) =>
    ipcRenderer.invoke('dialog-set-shortcut', hide, immersive),
  close: (result: { hide: string; immersive: string } | null) =>
    ipcRenderer.send('dialog-close', result),
});

contextBridge.exposeInMainWorld('bookmarkAPI', {
  save: (url: string, alias: string) => ipcRenderer.invoke('bookmark-save', url, alias),
  update: (index: number, url: string, alias: string) =>
    ipcRenderer.invoke('bookmark-update', index, url, alias),
  close: (result: { url: string; alias: string; index?: number } | null) =>
    ipcRenderer.send('bookmark-close', result),
  getCurrentUrl: () => ipcRenderer.invoke('get-current-url'),
});
