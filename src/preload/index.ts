// src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  navigateTo: (url: string) => ipcRenderer.invoke('navigate-to', url),
  setViewMode: (visible: boolean) => ipcRenderer.send('set-view-mode', visible),
  onToggleSearchBar: (callback: () => void) => {
    ipcRenderer.on('toggle-search-bar', (_event, ...args) => callback());
  },

  // 🟢 新增：发送切换置顶命令
  toggleAlwaysOnTop: () => ipcRenderer.send('toggle-always-on-top'),

  // 🟢 新增：监听置顶状态变化 (用于改变按钮颜色)
  onAlwaysOnTopChanged: (callback: (isPinned: boolean) => void) => {
    ipcRenderer.on('always-on-top-changed', (_event, isPinned) => callback(isPinned));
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