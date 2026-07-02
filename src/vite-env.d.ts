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

  // 🟢 8. 全局隐藏快捷键
  getHideShortcut: () => Promise<{ success: boolean; shortcut?: string; error?: string }>;
  setHideShortcut: (shortcut: string) => Promise<{ success: boolean; error?: string }>;
  openShortcutDialog: () => Promise<{ success: boolean; shortcut?: string | null }>;

  // 🆕 9. 主页 + 收藏 + 后退
  navigateHome: () => Promise<{ success: boolean }>;
  navigateBack: () => Promise<{ success: boolean }>;
  getCurrentUrl: () => Promise<{ success: boolean; url: string }>;
  canGoBack: () => Promise<{ success: boolean; canGoBack: boolean }>;
  openBookmarkDialog: () => Promise<{ success: boolean; result?: { url: string; alias: string } | null }>;
}

declare global {
  interface Window {
    electron: IElectronAPI;
  }
}

export {};