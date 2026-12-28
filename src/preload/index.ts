// src/preload/index.ts — 主窗口专用 preload（最小权限）
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  // ── 导航 ──
  navigateTo: (url: string) => ipcRenderer.invoke('navigate-to', url),
  navigateHome: () => ipcRenderer.invoke('navigate-home'),
  navigateBack: () => ipcRenderer.invoke('navigate-back'),
  navigateForward: () => ipcRenderer.invoke('navigate-forward'),
  reload: () => ipcRenderer.invoke('navigate-reload'),
  stopLoading: () => ipcRenderer.invoke('navigate-stop'),
  getCurrentUrl: () => ipcRenderer.invoke('get-current-url'),
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),

  // ── 视图模式 ──
  setViewMode: (status: { isImmersive: boolean; isFindOpen?: boolean }) =>
    ipcRenderer.send('set-view-mode', status),
  setOverlayOpen: (open: boolean) => ipcRenderer.send('set-overlay-open', open),
  onToggleSearchBar: (cb: () => void) => {
    ipcRenderer.on('toggle-search-bar', () => cb());
  },
  onToggleFindBar: (cb: () => void) => {
    ipcRenderer.on('toggle-find-bar', () => cb());
  },
  onFocusAddressBar: (cb: () => void) => {
    ipcRenderer.on('focus-address-bar', () => cb());
  },

  // ── 窗口控制 ──
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  maximizeWindow: () => ipcRenderer.send('window-maximize'),
  unmaximizeWindow: () => ipcRenderer.send('window-unmaximize'),
  toggleMaximizeWindow: () => ipcRenderer.send('window-toggle-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  onWindowStateChanged: (cb: (state: { isMaximized: boolean; isFullScreen: boolean }) => void) => {
    ipcRenderer.on('window-state-changed', (_e, state) => cb(state));
  },

  // ── 置顶 / 单页 ──
  toggleAlwaysOnTop: () => ipcRenderer.send('toggle-always-on-top'),
  onAlwaysOnTopChanged: (cb: (isPinned: boolean) => void) => {
    ipcRenderer.on('always-on-top-changed', (_e, isPinned) => cb(isPinned));
  },
  toggleForceSinglePage: () => ipcRenderer.send('toggle-force-single-page'),
  onForceSinglePageChanged: (cb: (isForce: boolean) => void) => {
    ipcRenderer.on('force-single-page-changed', (_e, isForce) => cb(isForce));
  },

  // ── 沉浸模式 ──
  onImmersiveModeChanged: (cb: (isImmersive: boolean) => void) => {
    ipcRenderer.on('immersive-mode-changed', (_e, isImmersive) => cb(isImmersive));
  },

  // ── 快捷键设置 ──
  getHideShortcut: () => ipcRenderer.invoke('get-hide-shortcut'),
  setHideShortcut: (shortcut: string) => ipcRenderer.invoke('set-hide-shortcut', shortcut),
  openShortcutDialog: () => ipcRenderer.invoke('open-shortcut-dialog'),

  // ── 收藏夹 ──
  bookmarkGetAll: () => ipcRenderer.invoke('bookmark-get-all'),
  bookmarkRemove: (index: number) => ipcRenderer.invoke('bookmark-remove', index),
  bookmarkUpdate: (index: number, url: string, alias: string) =>
    ipcRenderer.invoke('bookmark-update', index, url, alias),
  openBookmarkDialog: (currentUrl?: string) =>
    ipcRenderer.invoke('open-bookmark-dialog', currentUrl),
  openBookmarkEdit: (index: number) => ipcRenderer.invoke('open-bookmark-edit', index),

  // ── 设置 ──
  getSettings: () => ipcRenderer.invoke('settings-get'),
  setSettings: (patch: Record<string, unknown>) => ipcRenderer.invoke('settings-set', patch),

  // ── 缩放 ──
  zoomIn: () => ipcRenderer.send('zoom-in'),
  zoomOut: () => ipcRenderer.send('zoom-out'),
  zoomReset: () => ipcRenderer.send('zoom-reset'),

  // ── 查找 ──
  findInPage: (text: string, options?: { forward?: boolean; findNext?: boolean }) =>
    ipcRenderer.send('find-in-page', text, options),
  stopFindInPage: () => ipcRenderer.send('stop-find-in-page'),
  onFindResult: (cb: (r: { activeMatchOrdinal: number; matches: number }) => void) => {
    ipcRenderer.on('find-result', (_e, r) => cb(r));
  },

  // ── 状态事件 ──
  onViewState: (cb: (state: any) => void) => {
    ipcRenderer.on('view-state', (_e, state) => cb(state));
  },
  onZoomChanged: (cb: (r: { percent: number; userZoom: number }) => void) => {
    ipcRenderer.on('zoom-changed', (_e, r) => cb(r));
  },

  // ── 下载 ──
  onDownloadEvent: (cb: (evt: { type: string; data: any }) => void) => {
    ipcRenderer.on('download-event', (_e, evt) => cb(evt));
  },
  showItemInFolder: (path: string) => ipcRenderer.send('show-item-in-folder', path),
  openPath: (path: string) => ipcRenderer.send('open-path', path),

  // ── 其他 ──
  toggleDevTools: () => ipcRenderer.send('toggle-devtools'),
  openAbout: () => ipcRenderer.invoke('open-about'),
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', api);
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore
  window.electron = api;
}
