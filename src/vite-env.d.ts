// src/vite-env.d.ts
/// <reference types="vite/client" />

interface IElectronAPI {
  // 1. 导航
  navigateTo: (url: string) => Promise<{ success: boolean; error?: string }>;

  // 2. 视图模式 (同步状态给主进程)
  setViewMode: (status: { isExpanded: boolean; isImmersive: boolean }) => void;

  // 3. 监听器
  onToggleSearchBar: (callback: () => void) => void;

  // 4. 置顶
  toggleAlwaysOnTop: () => void;
  onAlwaysOnTopChanged: (callback: (isPinned: boolean) => void) => void;

  // 5. 强制单页
  toggleForceSinglePage: () => void;
  onForceSinglePageChanged: (callback: (isForce: boolean) => void) => void;

  // 🟢 6. 窗口控制 (新增)
  minimizeWindow: () => void;
  closeWindow: () => void;

  // 🟢 7. 沉浸模式监听 (新增)
  onImmersiveModeChanged: (callback: (isImmersive: boolean) => void) => void;
}

declare global {
  interface Window {
    electron: IElectronAPI;
  }
}

export {};