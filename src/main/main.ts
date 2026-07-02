// src/main/main.ts
import { app, BrowserWindow, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage, WebContents, dialog } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './core/Logger';
import { ViewManager } from './core/ViewManager';
import { ShortcutDialog } from './core/ShortcutDialog';
import { BookmarkDialog } from './core/BookmarkDialog';
import { store } from './core/Store';
import { isValidTargetUrl } from './utils/validators';

let mainWindow: BrowserWindow | null = null;
let viewManager: ViewManager | null = null;
let isForceSinglePage = true;
let tray: Tray | null = null;

// 记录沉浸状态（主进程维护一份，用于托盘菜单勾选）
let isImmersiveMode = false;

// 记录当前注册的隐藏快捷键
let currentHideShortcut: string | null = null;
// 🆕 当前注册的沉浸模式快捷键
let currentImmersiveShortcut: string | null = null;

declare global { namespace Electron { interface App { isQuitting?: boolean; } } }

// 🟢 注册/更新全局隐藏快捷键
function registerHideShortcut() {
  // 先注销旧的快捷键
  if (currentHideShortcut) {
    globalShortcut.unregister(currentHideShortcut);
    logger.debug(`Unregistered old hide shortcut: ${currentHideShortcut}`);
  }

  // 从存储读取新快捷键
  const shortcut = store.get('hideShortcut');

  if (!shortcut) {
    logger.warn('No hide shortcut configured, skipping registration');
    currentHideShortcut = null;
    return;
  }

  try {
    const success = globalShortcut.register(shortcut, () => {
      if (!mainWindow) return;
      // 🆕 Toggle: 可见 → 隐藏; 隐藏/最小化 → 恢复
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

// 🆕 注册/更新沉浸模式切换快捷键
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
      // Toggle 沉浸模式
      isImmersiveMode = !isImmersiveMode;
      logger.debug(`Immersive shortcut: toggle to ${isImmersiveMode}`);
      mainWindow.webContents.send('immersive-mode-changed', isImmersiveMode);
      viewManager?.setViewStatus({ isExpanded: false, isImmersive: isImmersiveMode });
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

function createWindow() {
  let preloadPath = path.join(__dirname, 'preload/index.js');
  if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

  let iconPath = path.join(__dirname, '../../resources/icon.png');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.png');

  mainWindow = new BrowserWindow({
    width: 1200, height: 800,
    minWidth: 300, minHeight: 1,
    frame: false, // 🟢 关键：无系统边框，完全自定义
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      preload: preloadPath,
      sandbox: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.removeMenu();

  viewManager = new ViewManager(mainWindow);
  viewManager.updateBounds();
  viewManager.setForceSinglePage(isForceSinglePage);
  viewManager.loadHomePage(); // 🆕 启动加载主页

  // 🟢 注册 ESC 最小化监听 (对主窗口)
  //setupEscHandler(mainWindow.webContents);

  // 🟢 注册 ESC 最小化监听 (对网页视图，需等待创建)
  //const viewContents = viewManager.getWebContents();
  //if (viewContents) {
  //  setupEscHandler(viewContents);
  //}

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    let htmlPath = path.join(__dirname, '../dist/renderer/index.html');
    if (!fs.existsSync(htmlPath)) htmlPath = path.join(__dirname, '../renderer/index.html');
    mainWindow.loadFile(htmlPath);
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isValidTargetUrl(url)) {
        if (isForceSinglePage) {
            viewManager?.loadURL(url);
        } else {
            shell.openExternal(url);
        }
    }
    return { action: 'deny' };
  });

  // 窗口关闭隐藏逻辑
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
      return false;
    }
  });

  // 🟢 注册全局隐藏快捷键
  registerHideShortcut();
  // 🆕 注册沉浸模式快捷键
  registerImmersiveShortcut();
}

// 🟢 ESC 监听处理函数
//function setupEscHandler(contents: WebContents) {
//    contents.on('before-input-event', (event, input) => {
//        if (input.type === 'keyDown' && input.key === 'Escape') {
//            if (mainWindow && !mainWindow.isMinimized()) {
//                mainWindow.minimize();
//            }
//       }
//    });
//}

function createTray() {
  let iconPath = path.join(__dirname, '../../resources/icon.png');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.png');
  const icon = nativeImage.createFromPath(iconPath);

  tray = new Tray(icon);
  tray.setToolTip('Adaptive Web Viewer');

  // 2. 定义关于对话框函数
  const showAboutDialog = () => {
    dialog.showMessageBoxSync({
      type: 'info',
      title: '关于',
      message: 'Adaptive Web Viewer',
      detail: [
        '作者：Walden Coder',
        '版本：2.1.0',
        '',
        '免责声明：',
        '本软件为免费开源项目，仅供学习交流使用。',
        '严禁用于商业用途，使用本软件所产生的一切风险及法律责任由用户自行承担。',
        '开发者不对因使用本软件造成的任何直接或间接损失负责。'
      ].join('\n'),
      buttons: ['确定'],
      defaultId: 0,
      noLink: true
    });
  };


  const updateContextMenu = () => {
  const isVisible = mainWindow?.isVisible() || false;
  const contextMenu = Menu.buildFromTemplate([
    {
      label: isVisible ? '隐藏主窗口' : '显示主窗口',
      click: () => {
        if (isVisible) {
          mainWindow?.hide();
        } else {
          mainWindow?.show();
          mainWindow?.focus();
        }
        updateContextMenu(); // 刷新菜单，使“隐藏/显示”文字实时变化
      }
    },
    { type: 'separator' },
    {
      label: isImmersiveMode ? '退出沉浸模式 (显示标题栏)' : '开启沉浸模式 (隐藏标题栏)',
      type: 'checkbox',
      checked: isImmersiveMode,
      click: () => {
        // 切换状态
        isImmersiveMode = !isImmersiveMode;
        // 通知前端 UI 隐藏/显示 TopBar
        mainWindow?.webContents.send('immersive-mode-changed', isImmersiveMode);
        // 同时也通知 ViewManager 调整布局 (前端收到消息后也会发回 set-view-mode，双重保险)
        viewManager?.setViewStatus({
          isExpanded: false,   // 沉浸模式下自动收起搜索框（由前端控制，这里传 false 更严谨）
          isImmersive: isImmersiveMode
        });
        updateContextMenu(); // 刷新菜单，更新勾选状态
      }
    },
    { type: 'separator' },
    { label: '关于', click: showAboutDialog },
    { type: 'separator' },
    { label: '退出软件', click: () => { app.isQuitting = true; app.quit(); } }
  ]);
  tray?.setContextMenu(contextMenu);
};

  updateContextMenu();
  tray.on('click', () => {
    if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
  });
}

// --- IPC 监听 ---
ipcMain.handle('navigate-to', async (_, url: string) => {
  if (!isValidTargetUrl(url)) return { success: false, error: 'Invalid URL Protocol' };
  viewManager?.loadURL(url);
  return { success: true };
});

// 🟢 响应前端视图状态变化
ipcMain.on('set-view-mode', (_, status: { isExpanded: boolean; isImmersive: boolean }) => {
  // 更新 Main 里的状态记录
  isImmersiveMode = status.isImmersive;
  viewManager?.setViewStatus(status);
});

ipcMain.on('toggle-always-on-top', () => {
  if (!mainWindow) return;
  const newState = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(newState);
  mainWindow.webContents.send('always-on-top-changed', newState);
});

ipcMain.on('toggle-force-single-page', () => {
    if (!mainWindow || !viewManager) return;
    isForceSinglePage = !isForceSinglePage;
    viewManager.setForceSinglePage(isForceSinglePage);
    mainWindow.webContents.send('force-single-page-changed', isForceSinglePage);
});

// 🟢 窗口控制 IPC
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-close', () => mainWindow?.close()); // 触发 hide

// 🟢 全局隐藏快捷键 IPC
ipcMain.handle('get-hide-shortcut', () => {
  return { success: true, shortcut: store.get('hideShortcut') };
});

ipcMain.handle('set-hide-shortcut', async (_, newShortcut: string) => {
  try {
    // 验证快捷键格式 (简单验证)
    if (!newShortcut || typeof newShortcut !== 'string') {
      return { success: false, error: 'Invalid shortcut format' };
    }

    // 存储新快捷键
    store.set('hideShortcut', newShortcut);

    // 重新注册快捷键
    registerHideShortcut();

    logger.info(`Hide shortcut updated to: ${newShortcut}`);
    return { success: true };
  } catch (error) {
    logger.error('Failed to set hide shortcut', error);
    return { success: false, error: 'Failed to set shortcut' };
  }
});

// 🟢 打开快捷键设置对话框
ipcMain.handle('open-shortcut-dialog', async () => {
  const result = await ShortcutDialog.open();
  // 对话框内部已通过 dialog-set-shortcut 完成保存和注册，此处仅透传结果
  return { success: true, shortcut: result?.hide, immersiveShortcut: result?.immersive };
});

// 🆕 收藏夹
ipcMain.handle('bookmark-get-all', () => {
  return { success: true, bookmarks: store.get('bookmarks') };
});

ipcMain.handle('bookmark-remove', async (_, index: number) => {
  try {
    const list = [...store.get('bookmarks')];
    if (index < 0 || index >= list.length) return { success: false, error: 'Invalid index' };
    list.splice(index, 1);
    store.set('bookmarks', list);
    return { success: true };
  } catch (e) { return { success: false, error: '删除失败' }; }
});

ipcMain.handle('open-bookmark-dialog', async () => {
  const currentUrl = viewManager?.getCurrentURL() ?? '';
  const result = await BookmarkDialog.open(currentUrl);
  if (result) {
    const list = [...store.get('bookmarks')];
    if (!list.some(b => b.url === result.url)) {
      list.push({ url: result.url, alias: result.alias });
      store.set('bookmarks', list);
    }
  }
  return { success: true, result };
});

ipcMain.handle('bookmark-save', async (_, url: string, alias: string) => {
  if (!url || !alias) return { success: false, error: 'Invalid params' };
  return { success: true };
});

// 🆕 编辑收藏
ipcMain.handle('bookmark-update', async (_, index: number, url: string, alias: string) => {
  try {
    const list = [...store.get('bookmarks')];
    if (index < 0 || index >= list.length) return { success: false, error: 'Invalid index' };
    list[index] = { url, alias };
    store.set('bookmarks', list);
    return { success: true };
  } catch (e) { return { success: false, error: '更新失败' }; }
});

ipcMain.handle('open-bookmark-edit', async (_, index: number) => {
  const list = store.get('bookmarks');
  if (index < 0 || index >= list.length) return { success: false };
  const item = list[index];
  const result = await BookmarkDialog.open(undefined, { index, url: item.url, alias: item.alias });
  if (result) {
    const updated = [...store.get('bookmarks')];
    if (result.index != null && result.index >= 0) {
      updated[result.index] = { url: result.url, alias: result.alias };
      store.set('bookmarks', updated);
    }
  }
  return { success: true, result };
});

// 🆕 回到主页
ipcMain.handle('navigate-home', async () => {
  viewManager?.loadHomePage();
  return { success: true };
});

// 🆕 沉浸模式中键拖拽
let dragStartX = 0, dragStartY = 0, dragWinX = 0, dragWinY = 0;

ipcMain.on('immersive-drag-start', (_, sx: number, sy: number) => {
  if (!mainWindow) return;
  const [wx, wy] = mainWindow.getPosition();
  dragStartX = sx; dragStartY = sy;
  dragWinX = wx; dragWinY = wy;
});

ipcMain.on('immersive-drag-move', (_, sx: number, sy: number) => {
  if (!mainWindow) return;
  const dx = sx - dragStartX;
  const dy = sy - dragStartY;
  mainWindow.setPosition(dragWinX + dx, dragWinY + dy);
});

ipcMain.on('immersive-drag-end', () => {
  // nothing to clean up
});

// 🆕 获取当前 URL
ipcMain.handle('get-current-url', () => {
  return { success: true, url: viewManager?.getCurrentURL() ?? '' };
});

// 🆕 后退
ipcMain.handle('navigate-back', async () => {
  viewManager?.goBack();
  return { success: true };
});

ipcMain.handle('can-go-back', () => {
  return { success: true, canGoBack: viewManager?.canGoBack() ?? false };
});

// 🟢 对话框内部 IPC 处理器
ipcMain.handle('dialog-get-current-shortcut', () => {
  return {
    success: true,
    hideShortcut: store.get('hideShortcut'),
    immersiveShortcut: store.get('immersiveShortcut'),
  };
});

ipcMain.handle('dialog-set-shortcut', async (_, hideShortcut: string, immersiveShortcut: string) => {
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

// --- App 生命周期 ---
app.whenReady().then(() => {
  logger.info('App Starting...');
  createWindow();
  createTray();

  globalShortcut.register('CommandOrControl+L', () => {
    mainWindow?.webContents.send('toggle-search-bar');
  });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => {
  if (tray) tray.destroy();
  // 🟢 清理全局快捷键
  if (currentHideShortcut) {
    globalShortcut.unregister(currentHideShortcut);
  }
  if (currentImmersiveShortcut) {
    globalShortcut.unregister(currentImmersiveShortcut);
  }
});