// src/main/main.ts
import { app, BrowserWindow, ipcMain, shell, globalShortcut } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './core/Logger';
import { ViewManager } from './core/ViewManager';
import { isValidTargetUrl } from './utils/validators';

let mainWindow: BrowserWindow | null = null;
let viewManager: ViewManager | null = null;

function createWindow() {
  let preloadPath = path.join(__dirname, 'preload/index.js');
  if (!fs.existsSync(preloadPath)) {
    preloadPath = path.join(__dirname, 'index.js');
  }

  mainWindow = new BrowserWindow({
    width: 1200, height: 800,
    minWidth: 1, minHeight: 1,
    frame: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      sandbox: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.removeMenu();

  viewManager = new ViewManager(mainWindow);
  // 初始化：默认为“收起状态”
  viewManager.setBounds(false);

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    // 🟢 修复：尝试多种可能的路径
    // 你的打包结构是 dist-electron/main.js 和 dist/renderer/index.html
    // 所以正确路径应该是 ../dist/renderer/index.html

    let htmlPath = path.join(__dirname, '../dist/renderer/index.html');

    // 如果找不到（兼容某些特殊的打包配置），再试试原来的路径
    if (!fs.existsSync(htmlPath)) {
      htmlPath = path.join(__dirname, '../renderer/index.html');
    }

    mainWindow.loadFile(htmlPath);
  }
  //mainWindow.webContents.openDevTools({ mode: 'detach' });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isValidTargetUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// --- IPC 监听 ---
ipcMain.handle('navigate-to', async (_, url: string) => {
  if (!isValidTargetUrl(url)) return { success: false, error: 'Invalid URL Protocol' };
  try {
    viewManager?.loadURL(url);
    return { success: true };
  } catch (e) {
    return { success: false, error: 'Navigation failed' };
  }
});

ipcMain.on('set-view-mode', (_, isExpanded: boolean) => {
  viewManager?.setBounds(isExpanded);
});

// 🟢 新增：监听“切换置顶”请求
ipcMain.on('toggle-always-on-top', (event) => {
  if (!mainWindow) return;

  // 1. 获取当前状态
  const isTop = mainWindow.isAlwaysOnTop();

  // 2. 取反（如果原来是置顶，就取消；反之亦然）
  const newState = !isTop;
  mainWindow.setAlwaysOnTop(newState);

  // 3. 把新状态发回给前端，以便更新按钮样式
  // 注意：这里我们复用 webContents 发送消息
  mainWindow.webContents.send('always-on-top-changed', newState);
});

// --- App 生命周期 ---
app.whenReady().then(() => {
  logger.info('App Starting...');
  createWindow();

  // 快捷键仅作备用
  globalShortcut.register('CommandOrControl+L', () => {
    mainWindow?.webContents.send('toggle-search-bar');
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});