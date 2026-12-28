// src/vite-env.d.ts
/// <reference types="vite/client" />

export interface ViewState {
  url: string;
  title: string;
  favicon: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  isHome: boolean;
  isImmersive: boolean;
  zoomPercent: number;
  userZoom: number;
  scaleMode: 'adaptive' | 'original';
}

export interface AppSettings {
  scaleMode: 'adaptive' | 'original';
  designWidth: number;
  searchEngine: 'bing' | 'google' | 'duckduckgo';
  forceSinglePage: boolean;
  alwaysOnTop: boolean;
  hideShortcut: string;
  immersiveShortcut: string;
}

export interface Bookmark {
  url: string;
  alias: string;
}

export interface DownloadEvent {
  type: 'started' | 'progress' | 'done';
  data: {
    filename: string;
    state?: string;
    received?: number;
    total?: number;
    savePath?: string;
  };
}

interface IElectronAPI {
  navigateTo: (url: string) => Promise<{ success: boolean; error?: string; url?: string }>;
  navigateHome: () => Promise<{ success: boolean }>;
  navigateBack: () => Promise<{ success: boolean }>;
  navigateForward: () => Promise<{ success: boolean }>;
  reload: () => Promise<{ success: boolean }>;
  stopLoading: () => Promise<{ success: boolean }>;
  getCurrentUrl: () => Promise<{ success: boolean; url: string }>;
  openExternal: (url: string) => Promise<{ success: boolean }>;

  setViewMode: (status: { isImmersive: boolean; isFindOpen?: boolean }) => void;
  setOverlayOpen: (open: boolean) => void;
  onToggleSearchBar: (callback: () => void) => void;
  onToggleFindBar: (callback: () => void) => void;
  onFocusAddressBar: (callback: () => void) => void;

  minimizeWindow: () => void;
  maximizeWindow: () => void;
  unmaximizeWindow: () => void;
  toggleMaximizeWindow: () => void;
  closeWindow: () => void;
  onWindowStateChanged: (cb: (s: { isMaximized: boolean; isFullScreen: boolean }) => void) => void;

  toggleAlwaysOnTop: () => void;
  onAlwaysOnTopChanged: (cb: (isPinned: boolean) => void) => void;
  toggleForceSinglePage: () => void;
  onForceSinglePageChanged: (cb: (isForce: boolean) => void) => void;

  onImmersiveModeChanged: (cb: (isImmersive: boolean) => void) => void;

  getHideShortcut: () => Promise<{ success: boolean; shortcut?: string }>;
  setHideShortcut: (shortcut: string) => Promise<{ success: boolean; error?: string }>;
  openShortcutDialog: () => Promise<{ success: boolean; shortcut?: string | null }>;

  bookmarkGetAll: () => Promise<{ success: boolean; bookmarks: Bookmark[] }>;
  bookmarkRemove: (index: number) => Promise<{ success: boolean }>;
  bookmarkUpdate: (index: number, url: string, alias: string) => Promise<{ success: boolean }>;
  openBookmarkDialog: (currentUrl?: string) => Promise<{ success: boolean }>;
  openBookmarkEdit: (index: number) => Promise<{ success: boolean }>;

  getSettings: () => Promise<{ success: boolean; settings?: AppSettings }>;
  setSettings: (patch: Record<string, unknown>) => Promise<{ success: boolean }>;

  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;

  findInPage: (text: string, options?: { forward?: boolean; findNext?: boolean }) => void;
  stopFindInPage: () => void;
  onFindResult: (cb: (r: { activeMatchOrdinal: number; matches: number }) => void) => void;

  onViewState: (cb: (state: ViewState) => void) => void;
  onZoomChanged: (cb: (r: { percent: number; userZoom: number }) => void) => void;
  onDownloadEvent: (cb: (evt: DownloadEvent) => void) => void;
  showItemInFolder: (path: string) => void;
  openPath: (path: string) => void;

  toggleDevTools: () => void;
  openAbout: () => Promise<{ success: boolean }>;
}

declare global {
  interface Window {
    electron: IElectronAPI;
  }
}

export {};
