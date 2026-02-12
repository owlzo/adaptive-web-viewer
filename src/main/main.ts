// src/main/main.ts
import { app, BrowserWindow, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage, WebContents, dialog } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './core/Logger';
import { ViewManager } from './core/ViewManager';
import { isValidTargetUrl } from './utils/validators';

let mainWindow: BrowserWindow | null = null;
let viewManager: ViewManager | null = null;
let isForceSinglePage = true;
let tray: Tray | null = null;

// 记录沉浸状态（主进程维护一份，用于托盘菜单勾选）
let isImmersiveMode = false;

declare global { namespace Electron { interface App { isQuitting?: boolean; } } }

function createWindow() {
  let preloadPath = path.join(__dirname, 'preload/index.js');
  if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

  let iconPath = path.join(__dirname, '../../resources/icon.ico');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.ico');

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
  viewManager.updateBounds(); // 初始布局
  viewManager.setForceSinglePage(isForceSinglePage);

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
  let iconPath = path.join(__dirname, '../../resources/icon.ico');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.ico');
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
        '版本：1.1.0',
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
app.on('before-quit', () => { if (tray) tray.destroy(); });