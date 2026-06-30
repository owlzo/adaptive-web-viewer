// src/main/core/ShortcutDialog.ts
import { BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './Logger';

let shortcutDialog: BrowserWindow | null = null;
let pendingResolve: ((result: string | null) => void) | null = null;

// ── 现代 UI 内联 HTML ──────────────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  :root {
    --primary: #4f6ef7;
    --primary-hover: #3b5de7;
    --danger: #f5576c;
    --bg: #f0f2f5;
    --card: #ffffff;
    --text: #2c3e50;
    --muted: #8e99a4;
    --border: #e2e6ea;
    --radius: 10px;
    --shadow: 0 8px 30px rgba(0,0,0,.08);
  }
  * { margin:0; padding:0; box-sizing:border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    background: var(--bg);
    display: flex; align-items: center; justify-content: center;
    height: 100vh;
    user-select: none;
    -webkit-app-region: no-drag;
  }
  .card {
    width: 380px;
    background: var(--card);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 28px 24px 20px;
  }
  .card h2 {
    font-size: 17px; font-weight: 600; color: var(--text);
    margin-bottom: 20px; text-align: center;
  }
  .badge {
    display: flex; align-items: center; gap: 8px;
    background: #eef1ff; border-radius: 8px;
    padding: 10px 14px; margin-bottom: 18px;
    font-size: 13px; color: var(--primary);
  }
  .badge .label { color: var(--muted); font-size: 12px; }
  .badge code {
    font-family: "SF Mono", "Fira Code", "Consolas", monospace;
    font-weight: 600; font-size: 14px;
  }
  .field { margin-bottom: 14px; }
  .field input {
    width: 100%; padding: 12px 14px;
    border: 2px solid var(--border); border-radius: 8px;
    font-size: 15px; font-family: "SF Mono", "Fira Code", "Consolas", monospace;
    text-align: center; color: var(--text);
    background: #fafbfc; outline: none;
    transition: border-color .2s;
  }
  .field input:focus { border-color: var(--primary); }
  .field input.error { border-color: var(--danger); }
  .field .err-msg {
    display: none; align-items: center; gap: 5px;
    margin-top: 6px; font-size: 12px; color: var(--danger);
  }
  .field .err-msg.show { display: flex; }
  .btn {
    display: block; width: 100%; padding: 11px 0;
    border: none; border-radius: 8px; font-size: 14px;
    font-weight: 600; cursor: pointer; transition: all .2s;
    outline: none;
  }
  .btn:focus-visible { box-shadow: 0 0 0 3px rgba(79,110,247,.35); }
  .btn-capture {
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    color: #fff; margin-bottom: 10px;
  }
  .btn-capture:hover { opacity: .92; transform: translateY(-1px); }
  .btn-capture:active { transform: translateY(0); }
  .btn-capture.capturing {
    background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%,100% { box-shadow: 0 0 0 0 rgba(245,87,108,.4); }
    50%     { box-shadow: 0 0 0 10px rgba(245,87,108,0); }
  }
  .row { display: flex; gap: 10px; margin-top: 6px; }
  .row .btn { flex: 1; }
  .btn-save  { background: var(--primary); color: #fff; }
  .btn-save:hover  { background: var(--primary-hover); }
  .btn-cancel { background: #e9ecef; color: var(--text); }
  .btn-cancel:hover { background: #dee2e6; }
  .hint { text-align: center; font-size: 12px; color: var(--muted); margin: 8px 0 0; }
</style>
</head>
<body>
<div class="card">
  <h2>⌨️ 全局隐藏快捷键</h2>

  <div class="badge">
    <span class="label">当前</span>
    <code id="currentLabel">加载中…</code>
  </div>

  <div class="field">
    <input type="text" id="inputEl" placeholder="点击下方按钮捕获按键" readonly tabindex="-1" />
    <div class="err-msg" id="errMsg">
      <span>⚠️</span><span id="errText"></span>
    </div>
  </div>

  <button class="btn btn-capture" id="captureBtn" tabindex="0">🎯 捕获按键</button>

  <div class="row">
    <button class="btn btn-cancel" id="cancelBtn" tabindex="0">取消</button>
    <button class="btn btn-save"   id="saveBtn"   tabindex="0">保存</button>
  </div>

  <p class="hint">按组合键后自动识别 · Esc 关闭</p>
</div>

<script>
(function () {
  const api = window.dialogAPI;
  const inputEl   = document.getElementById('inputEl');
  const captureBtn = document.getElementById('captureBtn');
  const saveBtn   = document.getElementById('saveBtn');
  const cancelBtn = document.getElementById('cancelBtn');
  const currentLabel = document.getElementById('currentLabel');
  const errMsg    = document.getElementById('errMsg');
  const errText   = document.getElementById('errText');

  let captured = '';
  let listening = false;

  // ── 加载当前快捷键 ──
  api.getCurrentShortcut().then(r => {
    if (r.success) {
      captured = r.shortcut || '';
      currentLabel.textContent = captured || '未设置';
      inputEl.value = captured || '';
    }
  }).catch(() => { currentLabel.textContent = '加载失败'; });

  // ── 显示/清除错误 ──
  function showErr(msg) {
    errText.textContent = msg;
    errMsg.classList.add('show');
    inputEl.classList.add('error');
  }
  function clearErr() {
    errMsg.classList.remove('show');
    inputEl.classList.remove('error');
  }

  // ── 按键捕获 ──
  function startCapture() {
    if (listening) return;
    listening = true;
    captureBtn.textContent = '🔴 请按下组合键…';
    captureBtn.classList.add('capturing');
    inputEl.value = '';
    clearErr();

    document.addEventListener('keydown', onKey, { capture: true });
  }

  function stopCapture(shortcut) {
    listening = false;
    captureBtn.textContent = '🎯 捕获按键';
    captureBtn.classList.remove('capturing');
    document.removeEventListener('keydown', onKey, true);
    if (shortcut) {
      captured = shortcut;
      inputEl.value = shortcut;
    }
  }

  function onKey(e) {
    e.preventDefault();
    e.stopPropagation();

    // ESC 交给全局关闭处理
    if (e.key === 'Escape') return;

    const modifiers = [];
    if (e.ctrlKey || e.metaKey) modifiers.push('CommandOrControl');
    if (e.shiftKey) modifiers.push('Shift');
    if (e.altKey) modifiers.push('Alt');

    const key = e.key;
    // 忽略纯修饰键
    if (['Control','Meta','Shift','Alt'].includes(key)) return;

    const shortcut = [
      ...modifiers,
      key.length === 1 ? key.toUpperCase() : key
    ].join('+');

    stopCapture(shortcut);
  }

  captureBtn.addEventListener('click', startCapture);
  // Space / Enter 也可触发捕获
  captureBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startCapture(); }
  });

  // ── 保存 ──
  function doSave() {
    const val = captured.trim();
    if (!val) { showErr('请先捕获一个快捷键组合'); return; }
    api.setShortcut(val).then(r => {
      if (r.success) {
        api.close(val);
      } else {
        showErr(r.error || '保存失败');
      }
    }).catch(err => showErr(err.message || '未知错误'));
  }
  saveBtn.addEventListener('click', doSave);
  saveBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doSave(); }
  });

  // ── 取消 ──
  function doCancel() { api.close(null); }
  cancelBtn.addEventListener('click', doCancel);
  cancelBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doCancel(); }
  });

  // ── ESC 关闭 ──
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); doCancel(); }
  }, { capture: true });

  // ── 自动聚焦捕获按钮 ──
  captureBtn.focus();
})();
</script>
</body>
</html>`;

// ── 模块导出 ──────────────────────────────────────────────────
export const ShortcutDialog = {
  open(): Promise<string | null> {
    return new Promise((resolve) => {
      // 防止旧 Promise 悬挂：更新 resolve 并清理旧的 once 监听
      pendingResolve = resolve;
      ipcMain.removeAllListeners('dialog-close');

      // 对话框已存在 → 聚焦复用
      if (shortcutDialog && !shortcutDialog.isDestroyed()) {
        shortcutDialog.focus();
        shortcutDialog.show();
        _bindClose();
        return;
      }

      // 解析 preload 路径（与主窗口共用同一个 preload 脚本）
      let preloadPath = path.join(__dirname, 'preload/index.js');
      if (!fs.existsSync(preloadPath)) {
        preloadPath = path.join(__dirname, 'index.js');
      }

      // 图标路径
      let iconPath = path.join(__dirname, '../../resources/icon.png');
      if (!fs.existsSync(iconPath)) {
        iconPath = path.join(process.cwd(), 'resources/icon.png');
      }

      shortcutDialog = new BrowserWindow({
        width: 420,
        height: 420,
        resizable: false,
        fullscreenable: false,
        minimizable: false,
        maximizable: false,
        modal: true,
        parent: BrowserWindow.getFocusedWindow() ?? undefined,
        alwaysOnTop: true,
        frame: true,
        title: '快捷键设置 — Adaptive Web Viewer',
        icon: fs.existsSync(iconPath) ? iconPath : undefined,
        webPreferences: {
          preload: preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
        },
      });

      shortcutDialog.removeMenu();
      shortcutDialog.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));

      _bindClose();

      shortcutDialog.on('closed', () => {
        shortcutDialog = null;
        pendingResolve = null;
      });
    });
  }
};

/** 绑定 dialog-close IPC，解决重复打开时旧 Promise 悬挂问题 */
function _bindClose() {
  ipcMain.once('dialog-close', (_event, result: string | null) => {
    const resolve = pendingResolve;
    // 先清理再 resolve，防止 closed 事件二次触发
    pendingResolve = null;
    if (shortcutDialog && !shortcutDialog.isDestroyed()) {
      shortcutDialog.close();
    }
    resolve?.(result);
  });
}
