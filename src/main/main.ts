// src/main/main.ts
import {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  dialog,
  IpcMainEvent,
  IpcMainInvokeEvent,
  WebContents,
} from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './core/Logger';
import { ViewManager } from './core/ViewManager';
import { ShortcutDialog } from './core/ShortcutDialog';
import { BookmarkDialog } from './core/BookmarkDialog';
import { store, Bookmark } from './core/Store';
import { normalizeUrl, isValidTargetUrl } from './utils/validators';
import type { ScaleMode } from './utils/zoom';
import type { SearchEngine } from './utils/validators';

// ── 单实例锁 ──────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let viewManager: ViewManager | null = null;
let isForceSinglePage = true;
let tray: Tray | null = null;
let isImmersiveMode = false;
let currentHideShortcut: string | null = null;
let currentImmersiveShortcut: string | null = null;
let isQuitting = false;

declare global { namespace Electron { interface App { isQuitting?: boolean; } } }

// ── 安全：sender 校验 ──────────────────────────────────────
function isMainSender(sender: WebContents): boolean {
  return !!mainWindow && !mainWindow.isDestroyed() && sender === mainWindow.webContents;
}

function isViewSender(sender: WebContents): boolean {
  return !!viewManager && sender === viewManager.getWebContents();
}

/** 仅允许主页（data: URL）调用收藏夹相关接口 */
function isHomeSender(sender: WebContents): boolean {
  return isViewSender(sender) && sender.getURL().startsWith('data:text/html');
}

/** 仅允许对话框（data: URL）调用对话框接口 */
function isDialogSender(sender: WebContents): boolean {
  const win = BrowserWindow.fromWebContents(sender);
  return !!win && !win.isDestroyed() && win !== mainWindow && sender.getURL().startsWith('data:text/html');
}

function guardEvent(event: IpcMainEvent, check: (s: WebContents) => boolean): boolean {
  if (!check(event.sender)) {
    logger.warn(`Blocked IPC from unauthorized sender: ${event.sender.getURL()}`);
    return false;
  }
  return true;
}

function guardInvoke(event: IpcMainInvokeEvent, check: (s: WebContents) => boolean): boolean {
  if (!check(event.sender)) {
    logger.warn(`Blocked IPC invoke from unauthorized sender: ${event.sender.getURL()}`);
    return false;
  }
  return true;
}

// ── 快捷键注册 ────────────────────────────────────────────
function registerHideShortcut() {
  if (currentHideShortcut) {
    globalShortcut.unregister(currentHideShortcut);
    logger.debug(`Unregistered old hide shortcut: ${currentHideShortcut}`);
  }

  const shortcut = store.get('hideShortcut');
  if (!shortcut) {
    logger.warn('No hide shortcut configured, skipping registration');
    currentHideShortcut = null;
    return;
  }

  try {
    const success = globalShortcut.register(shortcut, () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
        logger.debug(`Hide shortcut triggered (hide): ${shortcut}`);
        mainWindow.minimize();
      } else {
        logger.debug(`Hide shortcut triggered (show): ${shortcut}`);
        mainWindow.show();
        mainWindow.focus();
      }
    });

    if (success) {
      currentHideShortcut = shortcut;
      logger.info(`Hide shortcut registered: ${shortcut}`);
    } else {
      logger.error(`Failed to register hide shortcut: ${shortcut}`);
      currentHideShortcut = null;
    }
  } catch (error) {
    logger.error(`Error registering hide shortcut: ${shortcut}`, error);
    currentHideShortcut = null;
  }
}

function registerImmersiveShortcut() {
  if (currentImmersiveShortcut) {
    globalShortcut.unregister(currentImmersiveShortcut);
    logger.debug(`Unregistered old immersive shortcut: ${currentImmersiveShortcut}`);
  }

  const shortcut = store.get('immersiveShortcut');
  if (!shortcut) {
    logger.warn('No immersive shortcut configured');
    currentImmersiveShortcut = null;
    return;
  }

  try {
    const success = globalShortcut.register(shortcut, () => {
      if (!mainWindow) return;
      isImmersiveMode = !isImmersiveMode;
      logger.debug(`Immersive shortcut: toggle to ${isImmersiveMode}`);
      mainWindow.webContents.send('immersive-mode-changed', isImmersiveMode);
      viewManager?.setViewStatus({ isImmersive: isImmersiveMode, isFindOpen: false });
      rebuildTrayMenu();
    });

    if (success) {
      currentImmersiveShortcut = shortcut;
      logger.info(`Immersive shortcut registered: ${shortcut}`);
    } else {
      logger.error(`Failed to register immersive shortcut: ${shortcut}`);
      currentImmersiveShortcut = null;
    }
  } catch (error) {
    logger.error(`Error registering immersive shortcut: ${shortcut}`, error);
    currentImmersiveShortcut = null;
  }
}

// ── 窗口状态持久化 ────────────────────────────────────────
function restoreBounds(): { width: number; height: number; x?: number; y?: number } {
  const saved = store.get('windowBounds');
  if (saved && saved.width >= 300 && saved.height >= 200) {
    return { width: saved.width, height: saved.height, x: saved.x, y: saved.y };
  }
  return { width: 1200, height: 800 };
}

function persistBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMaximized() || mainWindow.isFullScreen()) return;
  const bounds = mainWindow.getBounds();
  store.set('windowBounds', {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    isMaximized: false,
  });
}

function sendWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('window-state-changed', {
    isMaximized: mainWindow.isMaximized(),
    isFullScreen: mainWindow.isFullScreen(),
  });
}

// ── 主窗口 ────────────────────────────────────────────────
function createWindow() {
  let preloadPath = path.join(__dirname, 'preload', 'index.js');
  if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

  let iconPath = path.join(__dirname, '../../resources/icon.ico');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.ico');
  if (!fs.existsSync(iconPath)) iconPath = path.join(__dirname, '../../resources/icon.png');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.png');

  const bounds = restoreBounds();
  const alwaysOnTop = store.get('alwaysOnTop') ?? false;
  isForceSinglePage = store.get('forceSinglePage') ?? true;

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 360,
    minHeight: 240,
    frame: false,
    autoHideMenuBar: true,
    icon: iconPath,
    alwaysOnTop,
    backgroundColor: '#f5f5f7',
    webPreferences: {
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });

  mainWindow.removeMenu();

  viewManager = new ViewManager(mainWindow);
  viewManager.updateBounds();
  viewManager.setForceSinglePage(isForceSinglePage);
  viewManager.loadHomePage();

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    let htmlPath = path.join(__dirname, '../dist/renderer/index.html');
    if (!fs.existsSync(htmlPath)) htmlPath = path.join(__dirname, '../renderer/index.html');
    mainWindow.loadFile(htmlPath);
  }

  // 主窗口链接一律走外部浏览器（不加载任意外部内容到 UI 层）
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isValidTargetUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // 窗口关闭 → 隐藏到托盘
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
      return false;
    }
  });

  // 窗口状态事件
  mainWindow.on('show', () => { rebuildTrayMenu(); sendWindowState(); });
  mainWindow.on('hide', () => rebuildTrayMenu());
  mainWindow.on('minimize', () => rebuildTrayMenu());
  mainWindow.on('restore', () => rebuildTrayMenu());
  mainWindow.on('maximize', () => { sendWindowState(); rebuildTrayMenu(); });
  mainWindow.on('unmaximize', () => { sendWindowState(); rebuildTrayMenu(); });
  mainWindow.on('enter-full-screen', sendWindowState);
  mainWindow.on('leave-full-screen', sendWindowState);

  let saveTimer: NodeJS.Timeout | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(persistBounds, 400);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);

  // 本地快捷键（仅窗口聚焦时生效，不抢占系统全局快捷键）
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const key = input.key.toLowerCase();

    if (ctrl && key === 'l') {
      event.preventDefault();
      mainWindow?.webContents.send('focus-address-bar');
    } else if (ctrl && key === 'f') {
      event.preventDefault();
      mainWindow?.webContents.send('toggle-find-bar');
    } else if (ctrl && key === 'h' && !input.shift && !input.alt) {
      // 窗口内快捷隐藏（全局老板键之外的本地方便入口）
      if (mainWindow) {
        if (mainWindow.isVisible() && !mainWindow.isMinimized()) mainWindow.minimize();
        else { mainWindow.show(); mainWindow.focus(); }
      }
    } else if (key === 'f12' || (ctrl && input.shift && key === 'i')) {
      event.preventDefault();
      viewManager?.toggleDevTools();
    }
  });

  registerHideShortcut();
  registerImmersiveShortcut();
}

// ── 系统托盘 ──────────────────────────────────────────────
function rebuildTrayMenu() {
  if (!tray) return;
  const isVisible = mainWindow?.isVisible() || false;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: isVisible ? '隐藏主窗口' : '显示主窗口',
      click: () => {
        if (mainWindow?.isVisible()) mainWindow.hide();
        else { mainWindow?.show(); mainWindow?.focus(); }
      },
    },
    { type: 'separator' },
    {
      label: isImmersiveMode ? '退出沉浸模式 (显示标题栏)' : '开启沉浸模式 (隐藏标题栏)',
      type: 'checkbox',
      checked: isImmersiveMode,
      click: () => {
        isImmersiveMode = !isImmersiveMode;
        mainWindow?.webContents.send('immersive-mode-changed', isImmersiveMode);
        viewManager?.setViewStatus({ isImmersive: isImmersiveMode, isFindOpen: false });
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
    { label: '关于', click: showAboutDialog },
    { type: 'separator' },
    { label: '退出软件', click: () => { isQuitting = true; app.isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(contextMenu);
}

function resolveTrayIcon() {
  // 多尺寸 ICO 优先（Windows 任务栏/托盘清晰度最佳），退回 PNG
  const candidates = [
    path.join(__dirname, '../../resources/icon.ico'),
    path.join(process.cwd(), 'resources/icon.ico'),
    path.join(__dirname, '../../resources/icon.png'),
    path.join(process.cwd(), 'resources/icon.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return nativeImage.createEmpty();
}

function createTray() {
  const icon = resolveTrayIcon();

  tray = new Tray(icon);
  tray.setToolTip('Adaptive Web Viewer');
  rebuildTrayMenu();
  tray.on('click', () => {
    if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
  });
}

function showAboutDialog() {
  dialog.showMessageBoxSync({
    type: 'info',
    title: '关于',
    message: 'Adaptive Web Viewer',
    detail: [
      '作者：Walden Coder',
      '版本：3.0.0',
      '',
      '免责声明：',
      '本软件为免费开源项目，仅供学习交流使用。',
      '严禁用于商业用途，使用本软件所产生的一切风险及法律责任由用户自行承担。',
      '开发者不对因本软件造成的任何直接或间接损失负责。',
    ].join('\n'),
    buttons: ['确定'],
    defaultId: 0,
    noLink: true,
  });
}

// ── IPC：主窗口（sender 必须是主窗口） ────────────────────

ipcMain.handle('navigate-to', async (event, raw: string) => {
  if (!guardInvoke(event, isMainSender)) return { success: false, error: 'Unauthorized' };
  const engine = store.get('searchEngine') ?? 'bing';
  const url = normalizeUrl(raw, engine);
  if (!url) return { success: false, error: 'Invalid URL' };
  viewManager?.loadURL(url);
  return { success: true, url };
});

ipcMain.handle('navigate-home', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  viewManager?.loadHomePage();
  return { success: true };
});

ipcMain.handle('navigate-back', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  viewManager?.goBack();
  return { success: true };
});

ipcMain.handle('navigate-forward', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  viewManager?.goForward();
  return { success: true };
});

ipcMain.handle('navigate-reload', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  viewManager?.reload();
  return { success: true };
});

ipcMain.handle('navigate-stop', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  viewManager?.stop();
  return { success: true };
});

ipcMain.handle('get-current-url', (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false, url: '' };
  return { success: true, url: viewManager?.getCurrentURL() ?? '' };
});

ipcMain.handle('open-external', async (event, url: string) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  if (!isValidTargetUrl(url)) return { success: false, error: 'Invalid URL' };
  await shell.openExternal(url);
  return { success: true };
});

ipcMain.on('set-view-mode', (event, status: { isImmersive: boolean; isFindOpen?: boolean }) => {
  if (!guardEvent(event, isMainSender)) return;
  isImmersiveMode = status.isImmersive;
  viewManager?.setViewStatus(status);
});

ipcMain.on('set-overlay-open', (event, open: boolean) => {
  if (!guardEvent(event, isMainSender)) return;
  viewManager?.setOverlayOpen(!!open);
});

// 窗口控制
ipcMain.on('window-minimize', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  mainWindow?.minimize();
});
ipcMain.on('window-maximize', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  mainWindow?.maximize();
});
ipcMain.on('window-unmaximize', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  mainWindow?.unmaximize();
});
ipcMain.on('window-toggle-maximize', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window-close', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  mainWindow?.close();
});

// 置顶 / 单页
ipcMain.on('toggle-always-on-top', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  if (!mainWindow) return;
  const newState = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(newState);
  store.set('alwaysOnTop', newState);
  mainWindow.webContents.send('always-on-top-changed', newState);
});

ipcMain.on('toggle-force-single-page', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  if (!mainWindow || !viewManager) return;
  isForceSinglePage = !isForceSinglePage;
  viewManager.setForceSinglePage(isForceSinglePage);
  mainWindow.webContents.send('force-single-page-changed', isForceSinglePage);
});

// 快捷键
ipcMain.handle('get-hide-shortcut', (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  return { success: true, shortcut: store.get('hideShortcut') };
});

ipcMain.handle('set-hide-shortcut', async (event, newShortcut: string) => {
  if (!guardInvoke(event, isMainSender)) return { success: false, error: 'Unauthorized' };
  try {
    if (!newShortcut || typeof newShortcut !== 'string') {
      return { success: false, error: 'Invalid shortcut format' };
    }
    store.set('hideShortcut', newShortcut);
    registerHideShortcut();
    logger.info(`Hide shortcut updated to: ${newShortcut}`);
    return { success: true };
  } catch (error) {
    logger.error('Failed to set hide shortcut', error);
    return { success: false, error: 'Failed to set shortcut' };
  }
});

ipcMain.handle('open-shortcut-dialog', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  const result = await ShortcutDialog.open();
  return { success: true, shortcut: result?.hide, immersiveShortcut: result?.immersive };
});

// 收藏夹（主窗口）
ipcMain.handle('bookmark-get-all', (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false, bookmarks: [] };
  return { success: true, bookmarks: store.get('bookmarks') };
});

ipcMain.handle('bookmark-remove', async (event, index: number) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  return removeBookmark(index);
});

ipcMain.handle('bookmark-update', async (event, index: number, url: string, alias: string) => {
  // 主窗口与对话框（编辑收藏）均可调用，分别校验 sender
  if (!guardInvoke(event, (s) => isMainSender(s) || isDialogSender(s))) return { success: false };
  return updateBookmark(index, url, alias);
});

ipcMain.handle('open-bookmark-dialog', async (event, currentUrl?: string) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  const url = currentUrl ?? viewManager?.getCurrentURL() ?? '';
  return addBookmarkViaDialog(url);
});

ipcMain.handle('open-bookmark-edit', async (event, index: number) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  return editBookmarkViaDialog(index);
});

// 设置
ipcMain.handle('settings-get', (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  return {
    success: true,
    settings: {
      scaleMode: store.get('scaleMode'),
      designWidth: store.get('designWidth'),
      searchEngine: store.get('searchEngine'),
      forceSinglePage: store.get('forceSinglePage'),
      alwaysOnTop: store.get('alwaysOnTop'),
      hideShortcut: store.get('hideShortcut'),
      immersiveShortcut: store.get('immersiveShortcut'),
    },
  };
});

ipcMain.handle('settings-set', async (event, patch: Record<string, unknown>) => {
  if (!guardInvoke(event, isMainSender)) return { success: false, error: 'Unauthorized' };
  try {
    if (!patch || typeof patch !== 'object') return { success: false, error: 'Invalid patch' };

    if (typeof patch.scaleMode === 'string' && (patch.scaleMode === 'adaptive' || patch.scaleMode === 'original')) {
      viewManager?.setScaleMode(patch.scaleMode as ScaleMode);
    }
    if (typeof patch.designWidth === 'number' && Number.isFinite(patch.designWidth)) {
      viewManager?.setDesignWidth(patch.designWidth);
    }
    if (typeof patch.searchEngine === 'string' && ['bing', 'google', 'duckduckgo'].includes(patch.searchEngine)) {
      store.set('searchEngine', patch.searchEngine as SearchEngine);
    }
    return { success: true };
  } catch (error) {
    logger.error('Failed to apply settings', error);
    return { success: false, error: 'Failed to apply settings' };
  }
});

// 缩放
ipcMain.on('zoom-in', (event) => { if (guardEvent(event, isMainSender)) viewManager?.zoomIn(); });
ipcMain.on('zoom-out', (event) => { if (guardEvent(event, isMainSender)) viewManager?.zoomOut(); });
ipcMain.on('zoom-reset', (event) => { if (guardEvent(event, isMainSender)) viewManager?.resetZoom(); });

// 查找
ipcMain.on('find-in-page', (event, text: string, options?: { forward?: boolean; findNext?: boolean }) => {
  if (!guardEvent(event, isMainSender)) return;
  viewManager?.findInPage(text, options);
});
ipcMain.on('stop-find-in-page', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  viewManager?.stopFindInPage();
});

// 下载 / 文件
ipcMain.on('show-item-in-folder', (event, filePath: string) => {
  if (!guardEvent(event, isMainSender)) return;
  if (filePath) shell.showItemInFolder(filePath);
});
ipcMain.on('open-path', (event, filePath: string) => {
  if (!guardEvent(event, isMainSender)) return;
  if (filePath) shell.openPath(filePath).catch(() => {});
});

ipcMain.on('toggle-devtools', (event) => {
  if (!guardEvent(event, isMainSender)) return;
  viewManager?.toggleDevTools();
});

ipcMain.handle('open-about', async (event) => {
  if (!guardInvoke(event, isMainSender)) return { success: false };
  showAboutDialog();
  return { success: true };
});

// ── IPC：网页视图（sender 必须是 view webContents） ────────

// 沉浸模式中键拖拽
let dragStartX = 0, dragStartY = 0, dragWinX = 0, dragWinY = 0;

ipcMain.on('awv-drag-start', (event, sx: number, sy: number) => {
  if (!guardEvent(event, isViewSender)) return;
  if (!mainWindow || !isImmersiveMode) return;
  const [wx, wy] = mainWindow.getPosition();
  dragStartX = sx; dragStartY = sy;
  dragWinX = wx; dragWinY = wy;
});

ipcMain.on('awv-drag-move', (event, sx: number, sy: number) => {
  if (!guardEvent(event, isViewSender)) return;
  if (!mainWindow || !isImmersiveMode) return;
  mainWindow.setPosition(dragWinX + (sx - dragStartX), dragWinY + (sy - dragStartY));
});

ipcMain.on('awv-drag-end', (event) => {
  if (!guardEvent(event, isViewSender)) return;
});

ipcMain.on('awv-go-back', (event) => {
  if (!guardEvent(event, isViewSender)) return;
  viewManager?.goBack();
});

ipcMain.on('awv-retry', (event) => {
  if (!guardEvent(event, isViewSender)) return;
  viewManager?.reload();
});

ipcMain.on('awv-home', (event) => {
  if (!guardEvent(event, isViewSender)) return;
  viewManager?.loadHomePage();
});

// 主页专用（仅 data: 主页可调用）
ipcMain.handle('awv-navigate', async (event, raw: string) => {
  if (!guardInvoke(event, isHomeSender)) return { success: false, error: 'Unauthorized' };
  const engine = store.get('searchEngine') ?? 'bing';
  const url = normalizeUrl(raw, engine);
  if (!url) return { success: false, error: 'Invalid URL' };
  viewManager?.loadURL(url);
  return { success: true, url };
});

ipcMain.handle('awv-bookmark-get-all', (event) => {
  if (!guardInvoke(event, isHomeSender)) return { success: false, bookmarks: [] };
  return { success: true, bookmarks: store.get('bookmarks') };
});

ipcMain.handle('awv-bookmark-remove', async (event, index: number) => {
  if (!guardInvoke(event, isHomeSender)) return { success: false };
  return removeBookmark(index);
});

ipcMain.handle('awv-bookmark-add', async (event) => {
  if (!guardInvoke(event, isHomeSender)) return { success: false };
  return addBookmarkViaDialog(viewManager?.getCurrentURL() ?? '');
});

ipcMain.handle('awv-bookmark-edit', async (event, index: number) => {
  if (!guardInvoke(event, isHomeSender)) return { success: false };
  return editBookmarkViaDialog(index);
});

// ── 收藏夹业务逻辑 ────────────────────────────────────────
async function addBookmarkViaDialog(currentUrl: string) {
  const result = await BookmarkDialog.open(currentUrl || undefined);
  if (result) {
    const list = [...store.get('bookmarks')];
    if (!list.some((b) => b.url === result.url)) {
      list.push({ url: result.url, alias: result.alias });
      store.set('bookmarks', list);
    }
  }
  return { success: true, result };
}

async function editBookmarkViaDialog(index: number) {
  const list = store.get('bookmarks');
  if (index < 0 || index >= list.length) return { success: false };
  const item = list[index];
  const result = await BookmarkDialog.open(undefined, { index, url: item.url, alias: item.alias });
  if (result && result.index != null && result.index >= 0) {
    const updated = [...store.get('bookmarks')];
    if (result.index < updated.length) {
      updated[result.index] = { url: result.url, alias: result.alias };
      store.set('bookmarks', updated);
    }
  }
  return { success: true, result };
}

function removeBookmark(index: number) {
  try {
    const list = [...store.get('bookmarks')];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) {
      return { success: false, error: 'Invalid index' };
    }
    list.splice(index, 1);
    store.set('bookmarks', list);
    return { success: true };
  } catch (e) {
    logger.error('Failed to remove bookmark', e);
    return { success: false, error: '删除失败' };
  }
}

function updateBookmark(index: number, url: string, alias: string) {
  try {
    if (!url || !alias || !isValidTargetUrl(url)) return { success: false, error: 'Invalid params' };
    const list = [...store.get('bookmarks')];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) {
      return { success: false, error: 'Invalid index' };
    }
    list[index] = { url, alias };
    store.set('bookmarks', list);
    return { success: true };
  } catch (e) {
    logger.error('Failed to update bookmark', e);
    return { success: false, error: '更新失败' };
  }
}

// ── IPC：对话框（sender 必须是 data: 对话框） ──────────────

ipcMain.handle('dialog-get-current-shortcut', (event) => {
  if (!guardInvoke(event, isDialogSender)) return { success: false };
  return {
    success: true,
    hideShortcut: store.get('hideShortcut'),
    immersiveShortcut: store.get('immersiveShortcut'),
  };
});

ipcMain.handle('dialog-set-shortcut', async (event, hideShortcut: string, immersiveShortcut: string) => {
  if (!guardInvoke(event, isDialogSender)) return { success: false, error: 'Unauthorized' };
  try {
    if (!hideShortcut || !immersiveShortcut) {
      return { success: false, error: 'Invalid shortcut' };
    }
    store.set('hideShortcut', hideShortcut);
    store.set('immersiveShortcut', immersiveShortcut);
    registerHideShortcut();
    registerImmersiveShortcut();
    logger.info(`Shortcuts updated: hide=${hideShortcut}, immersive=${immersiveShortcut}`);
    return { success: true };
  } catch (error) {
    logger.error('Failed to set shortcuts', error);
    return { success: false, error: 'Failed to set shortcuts' };
  }
});

ipcMain.handle('bookmark-save', async (event, url: string, alias: string) => {
  if (!guardInvoke(event, isDialogSender)) return { success: false };
  if (!url || !alias || !isValidTargetUrl(url)) return { success: false, error: 'Invalid params' };
  return { success: true };
});

// ── App 生命周期 ──────────────────────────────────────────
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  logger.info('App Starting...');
  createWindow();
  createTray();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  isQuitting = true;
  app.isQuitting = true;
  persistBounds();
  if (tray) {
    tray.destroy();
    tray = null;
  }
  if (currentHideShortcut) globalShortcut.unregister(currentHideShortcut);
  if (currentImmersiveShortcut) globalShortcut.unregister(currentImmersiveShortcut);
  globalShortcut.unregisterAll();
});
