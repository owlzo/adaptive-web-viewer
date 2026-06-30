// src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  navigateTo: (url: string) => ipcRenderer.invoke('navigate-to', url),

  // 修改：同时传递展开状态和沉浸状态，以便计算高度
  setViewMode: (status: { isExpanded: boolean; isImmersive: boolean }) =>
    ipcRenderer.send('set-view-mode', status),

  onToggleSearchBar: (callback: () => void) => {
    ipcRenderer.on('toggle-search-bar', (_event, ...args) => callback());
  },

  toggleAlwaysOnTop: () => ipcRenderer.send('toggle-always-on-top'),
  onAlwaysOnTopChanged: (callback: (isPinned: boolean) => void) => {
    ipcRenderer.on('always-on-top-changed', (_event, isPinned) => callback(isPinned));
  },

  toggleForceSinglePage: () => ipcRenderer.send('toggle-force-single-page'),
  onForceSinglePageChanged: (callback: (isForce: boolean) => void) => {
    ipcRenderer.on('force-single-page-changed', (_event, isForce) => callback(isForce));
  },

  // 🟢 窗口控制
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  closeWindow: () => ipcRenderer.send('window-close'),

  // 🟢 沉浸模式
  onImmersiveModeChanged: (callback: (isImmersive: boolean) => void) => {
    ipcRenderer.on('immersive-mode-changed', (_event, isImmersive) => callback(isImmersive));
  },

  // 🟢 全局隐藏快捷键
  getHideShortcut: () => ipcRenderer.invoke('get-hide-shortcut'),
  setHideShortcut: (shortcut: string) => ipcRenderer.invoke('set-hide-shortcut', shortcut),
  openShortcutDialog: () => ipcRenderer.invoke('open-shortcut-dialog')
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', api);
    // 🆕 快捷键对话框专用 API（主窗口不使用，但共存无害）
    contextBridge.exposeInMainWorld('dialogAPI', {
      getCurrentShortcut: () => ipcRenderer.invoke('dialog-get-current-shortcut'),
      setShortcut: (shortcut: string) => ipcRenderer.invoke('dialog-set-shortcut', shortcut),
      close: (shortcut: string | null) => ipcRenderer.send('dialog-close', shortcut),
    });
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore
  window.electron = api;
}