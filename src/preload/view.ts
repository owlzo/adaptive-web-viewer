// src/preload/view.ts — 网页视图专用 preload
// 运行在沙箱化外部网页上下文：只暴露拖拽窗口、后退、错误页重试/回主页
// 主页（data: 协议）额外暴露导航 / 收藏夹接口；外部网站拿不到这些 API
import { contextBridge, ipcRenderer } from 'electron';

const base = {
  // 所有页面可用（主进程还会二次校验 sender 与沉浸状态）
  dragStart: (sx: number, sy: number) => ipcRenderer.send('awv-drag-start', sx, sy),
  dragMove: (sx: number, sy: number) => ipcRenderer.send('awv-drag-move', sx, sy),
  dragEnd: () => ipcRenderer.send('awv-drag-end'),
  goBack: () => ipcRenderer.send('awv-go-back'),
  retry: () => ipcRenderer.send('awv-retry'),
  home: () => ipcRenderer.send('awv-home'),
};

// 仅本地内联页面（主页 / 错误页，data: 协议）才挂载收藏夹与导航能力
const isLocalPage = (() => {
  try {
    return location.protocol === 'data:';
  } catch (e) {
    return false;
  }
})();

const localExtras = isLocalPage
  ? {
      navigate: (url: string) => ipcRenderer.invoke('awv-navigate', url),
      getBookmarks: () => ipcRenderer.invoke('awv-bookmark-get-all'),
      removeBookmark: (index: number) => ipcRenderer.invoke('awv-bookmark-remove', index),
      openBookmarkDialog: () => ipcRenderer.invoke('awv-bookmark-add'),
      editBookmark: (index: number) => ipcRenderer.invoke('awv-bookmark-edit', index),
    }
  : {};

contextBridge.exposeInMainWorld('awv', { ...base, ...localExtras });
