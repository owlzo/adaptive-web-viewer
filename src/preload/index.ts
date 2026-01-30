// src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  // 1. 导航
  navigateTo: (url: string) => ipcRenderer.invoke('navigate-to', url),

  // 2. 视图模式
  setViewMode: (visible: boolean) => ipcRenderer.send('set-view-mode', visible),

  // 3. 搜索栏显隐监听
  onToggleSearchBar: (callback: () => void) => {
    ipcRenderer.on('toggle-search-bar', (_event, ...args) => callback());
  },

  // 4. 置顶功能
  toggleAlwaysOnTop: () => ipcRenderer.send('toggle-always-on-top'),
  onAlwaysOnTopChanged: (callback: (isPinned: boolean) => void) => {
    ipcRenderer.on('always-on-top-changed', (_event, isPinned) => callback(isPinned));
  },

  // 🟢 5. 核心修复：强制单页模式接口
  // (之前可能这里漏了，或者名字写错了，请务必覆盖)
  toggleForceSinglePage: () => ipcRenderer.send('toggle-force-single-page'),

  onForceSinglePageChanged: (callback: (isForce: boolean) => void) => {
    ipcRenderer.on('force-single-page-changed', (_event, isForce) => callback(isForce));
  }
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