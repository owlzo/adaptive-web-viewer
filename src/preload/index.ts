// src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  navigateTo: (url: string) => ipcRenderer.invoke('navigate-to', url),
  navigateHome: () => ipcRenderer.invoke('navigate-home'), // 🆕
  navigateBack: () => ipcRenderer.invoke('navigate-back'), // 🆕
  getCurrentUrl: () => ipcRenderer.invoke('get-current-url'), // 🆕
  canGoBack: () => ipcRenderer.invoke('can-go-back'), // 🆕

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
      setShortcut: (hide: string, immersive: string) => ipcRenderer.invoke('dialog-set-shortcut', hide, immersive),
      close: (result: { hide: string; immersive: string } | null) => ipcRenderer.send('dialog-close', result),
    });
    // 🆕 主页 BrowserView 专用 API
    contextBridge.exposeInMainWorld('homeAPI', {
      navigate: (url: string) => ipcRenderer.invoke('navigate-to', url),
      getBookmarks: () => ipcRenderer.invoke('bookmark-get-all'),
      removeBookmark: (index: number) => ipcRenderer.invoke('bookmark-remove', index),
      openBookmarkDialog: () => ipcRenderer.invoke('open-bookmark-dialog'),
      editBookmark: (index: number) => ipcRenderer.invoke('open-bookmark-edit', index),
      dragStart: (sx: number, sy: number) => ipcRenderer.send('immersive-drag-start', sx, sy),
      dragMove: (sx: number, sy: number) => ipcRenderer.send('immersive-drag-move', sx, sy),
      dragEnd: () => ipcRenderer.send('immersive-drag-end'),
      goBack: () => ipcRenderer.invoke('navigate-back'), // 🆕 右键横滑后退
    });
    // 🆕 收藏添加对话框专用 API
    contextBridge.exposeInMainWorld('bookmarkAPI', {
      save: (url: string, alias: string) => ipcRenderer.invoke('bookmark-save', url, alias),
      update: (index: number, url: string, alias: string) => ipcRenderer.invoke('bookmark-update', index, url, alias), // 🆕
      close: (result: { url: string; alias: string; index?: number } | null) => ipcRenderer.send('bookmark-close', result),
      getCurrentUrl: () => ipcRenderer.invoke('get-current-url'),
    });
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore
  window.electron = api;
}