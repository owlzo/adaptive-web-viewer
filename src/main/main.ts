// src/main/main.ts
import { app, BrowserWindow, ipcMain, shell, globalShortcut } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './core/Logger';
import { ViewManager } from './core/ViewManager';
import { isValidTargetUrl } from './utils/validators';

let mainWindow: BrowserWindow | null = null;
let viewManager: ViewManager | null = null;

// 🟢 关键变量：记录当前是否强制单页 (默认为 true)
let isForceSinglePage = true;

function createWindow() {
  let preloadPath = path.join(__dirname, 'preload/index.js');
  if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

  let iconPath = path.join(__dirname, '../../resources/icon.ico');
  if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.ico');

  mainWindow = new BrowserWindow({
    width: 1200, height: 800,
    minWidth: 300, minHeight: 1,
    frame: true,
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
  viewManager.setBounds(false);

  // 🟢 初始化时同步状态
  viewManager.setForceSinglePage(isForceSinglePage);

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    let htmlPath = path.join(__dirname, '../dist/renderer/index.html');
    if (!fs.existsSync(htmlPath)) htmlPath = path.join(__dirname, '../renderer/index.html');
    mainWindow.loadFile(htmlPath);
  }

  // 拦截 Main Window 的跳转 (也遵循强制逻辑)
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
}

// --- IPC 监听 ---

ipcMain.handle('navigate-to', async (_, url: string) => {
  if (!isValidTargetUrl(url)) return { success: false, error: 'Invalid URL Protocol' };
  viewManager?.loadURL(url);
  return { success: true };
});

ipcMain.on('set-view-mode', (_, isExpanded: boolean) => {
  viewManager?.setBounds(isExpanded);
});

ipcMain.on('toggle-always-on-top', () => {
  if (!mainWindow) return;
  const newState = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(newState);
  mainWindow.webContents.send('always-on-top-changed', newState);
});

// 🟢 核心修复：监听切换强制单页模式
// 如果缺少这段代码，点击按钮将没有任何反应
ipcMain.on('toggle-force-single-page', () => {
    if (!mainWindow || !viewManager) return;

    // 1. 切换状态变量
    isForceSinglePage = !isForceSinglePage;

    // 2. 通知 ViewManager 改变拦截逻辑
    viewManager.setForceSinglePage(isForceSinglePage);

    // 3. 通知 前端 (App.tsx) 更新按钮图标
    mainWindow.webContents.send('force-single-page-changed', isForceSinglePage);
});

// --- App 生命周期 ---
app.whenReady().then(() => {
  logger.info('App Starting...');
  createWindow();
  globalShortcut.register('CommandOrControl+L', () => {
    mainWindow?.webContents.send('toggle-search-bar');
  });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });