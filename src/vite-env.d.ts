// src/vite-env.d.ts

/// <reference types="vite/client" />

interface IElectronAPI {
  // 1. 导航功能
  navigateTo: (url: string) => Promise<{ success: boolean; error?: string }>;

  // 2. 视图高度调整
  setViewMode: (visible: boolean) => void;

  // 3. 监听快捷键/信号
  onToggleSearchBar: (callback: () => void) => void;

  // 🟢 4. 新增：切换置顶状态
  toggleAlwaysOnTop: () => void;

  // 🟢 5. 新增：监听置顶状态变化 (带一个 boolean 参数)
  onAlwaysOnTopChanged: (callback: (isPinned: boolean) => void) => void;
}

declare global {
  interface Window {
    electron: IElectronAPI;
  }
}

export {};