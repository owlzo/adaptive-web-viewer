// src/vite-env.d.ts

/// <reference types="vite/client" />

interface IElectronAPI {
  // 1. 导航功能
  navigateTo: (url: string) => Promise<{ success: boolean; error?: string }>;

  // 2. 视图模式 (控制窗口高度 10px/60px)
  setViewMode: (visible: boolean) => void;

  // 3. 监听搜索栏快捷键
  onToggleSearchBar: (callback: () => void) => void;

  // 4. 切换置顶状态
  toggleAlwaysOnTop: () => void;
  onAlwaysOnTopChanged: (callback: (isPinned: boolean) => void) => void;

  // 🟢 5. 强制单页模式 (新增)
  toggleForceSinglePage: () => void;
  onForceSinglePageChanged: (callback: (isForce: boolean) => void) => void;

  // 🔴 已删除：goBack (因为侧边栏被移除了，这个接口也不需要了)
}

declare global {
  interface Window {
    electron: IElectronAPI;
  }
}

export {};