// src/main/core/DialogWindow.ts
// 通用原生模态对话框窗口创建（ShortcutDialog / BookmarkDialog 复用）
import { BrowserWindow, app } from 'electron';
import path from 'path';
import fs from 'fs';
import { resolveAppIconPath } from './AppIcon';

export function resolvePreload(name: string): string {
  // dist-electron/preload/<name>.js 优先
  let p = path.join(__dirname, 'preload', `${name}.js`);
  if (!fs.existsSync(p)) p = path.join(__dirname, 'preload', 'index.js');
  if (!fs.existsSync(p)) p = path.join(__dirname, `${name}.js`);
  return p;
}

export interface DialogOptions {
  width: number;
  height: number;
  title: string;
  preload: string;
  html: string;
}

export function createDialogWindow(opts: DialogOptions): BrowserWindow {
  const parent = BrowserWindow.getFocusedWindow() ?? undefined;
  const iconPath = resolveAppIconPath();

  const win = new BrowserWindow({
    width: opts.width,
    height: opts.height,
    resizable: false,
    fullscreenable: false,
    minimizable: false,
    maximizable: false,
    modal: true,
    parent,
    alwaysOnTop: true,
    frame: true,
    title: opts.title,
    icon: iconPath,
    webPreferences: {
      preload: opts.preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.removeMenu();
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(opts.html));
  return win;
}
