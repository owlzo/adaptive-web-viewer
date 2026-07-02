// src/main/core/ShortcutDialog.ts
import { BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './Logger';

let shortcutDialog: BrowserWindow | null = null;
let pendingResolve: ((result: { hide: string; immersive: string } | null) => void) | null = null;

// ── 双行内联 HTML ────────────────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  :root {
    --primary:#4f6ef7; --primary-hover:#3b5de7; --danger:#f5576c;
    --bg:#f0f2f5; --card:#fff; --text:#2c3e50; --muted:#8e99a4;
    --border:#e2e6ea; --radius:10px; --shadow:0 8px 30px rgba(0,0,0,.08);
  }
  * { margin:0; padding:0; box-sizing:border-box; }
  body {
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
    background:var(--bg); display:flex; align-items:center; justify-content:center;
    height:100vh; user-select:none; -webkit-app-region:no-drag;
  }
  .card { width:400px; background:var(--card); border-radius:var(--radius); box-shadow:var(--shadow); padding:24px 24px 18px; }
  .card h2 { font-size:17px; font-weight:600; color:var(--text); margin-bottom:18px; text-align:center; }
  .row-shortcut { display:flex; align-items:center; gap:10px; margin-bottom:12px; }
  .row-shortcut .label { width:70px; font-size:13px; color:var(--text); font-weight:500; flex-shrink:0; }
  .row-shortcut code {
    flex:1; display:block; padding:8px 10px; background:#fafbfc;
    border:2px solid var(--border); border-radius:8px;
    font-family:"SF Mono","Fira Code","Consolas",monospace;
    font-size:14px; color:var(--primary); text-align:center;
    min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
    transition:border-color .2s;
  }
  .row-shortcut code.capturing { border-color:var(--danger); animation:pulse2 1.2s ease-in-out infinite; }
  @keyframes pulse2 { 0%,100%{box-shadow:0 0 0 0 rgba(245,87,108,.4)} 50%{box-shadow:0 0 0 8px rgba(245,87,108,0)} }
  .btn-cap {
    width:72px; padding:8px 0; border:none; border-radius:8px;
    font-size:13px; font-weight:600; cursor:pointer; transition:all .2s;
    background:linear-gradient(135deg,#667eea,#764ba2); color:#fff;
    flex-shrink:0; outline:none;
  }
  .btn-cap:hover { opacity:.92; }
  .btn-cap:focus-visible { box-shadow:0 0 0 3px rgba(79,110,247,.35); }
  .btn-cap.capturing { background:linear-gradient(135deg,#f093fb,#f5576c); }
  .err-msg { display:none; font-size:12px; color:var(--danger); text-align:center; margin-bottom:8px; }
  .err-msg.show { display:block; }
  .row { display:flex; gap:10px; margin-top:12px; }
  .row .btn { flex:1; }
  .btn { display:block; width:100%; padding:10px 0; border:none; border-radius:8px; font-size:14px; font-weight:600; cursor:pointer; transition:all .2s; outline:none; }
  .btn:focus-visible { box-shadow:0 0 0 3px rgba(79,110,247,.35); }
  .btn-save { background:var(--primary); color:#fff; }
  .btn-save:hover { background:var(--primary-hover); }
  .btn-cancel { background:#e9ecef; color:var(--text); }
  .btn-cancel:hover { background:#dee2e6; }
  .hint { text-align:center; font-size:11px; color:var(--muted); margin-top:10px; }
</style>
</head>
<body>
<div class="card">
  <h2>⌨️ 快捷键设置</h2>

  <div class="row-shortcut">
    <span class="label">隐藏窗口</span>
    <code id="codeHide">加载中…</code>
    <button class="btn-cap" id="capHide" tabindex="0">🎯 捕获</button>
  </div>

  <div class="row-shortcut">
    <span class="label">沉浸模式</span>
    <code id="codeImm">加载中…</code>
    <button class="btn-cap" id="capImm" tabindex="0">🎯 捕获</button>
  </div>

  <div class="err-msg" id="errMsg">⚠️ <span id="errText"></span></div>

  <div class="row">
    <button class="btn btn-cancel" id="cancelBtn" tabindex="0">取消</button>
    <button class="btn btn-save"   id="saveBtn"   tabindex="0">保存</button>
  </div>

  <p class="hint">点击「捕获」后按组合键自动识别 · Esc 关闭</p>
</div>
<script>
(function () {
  var api = window.dialogAPI;
  var codeHide = document.getElementById('codeHide');
  var codeImm  = document.getElementById('codeImm');
  var capHide  = document.getElementById('capHide');
  var capImm   = document.getElementById('capImm');
  var errMsg   = document.getElementById('errMsg');
  var errText  = document.getElementById('errText');

  var hideShortcut = '';
  var immShortcut  = '';
  var activeTarget = null; // 'hide' | 'imm' | null

  // ── 加载 ──
  api.getCurrentShortcut().then(function (r) {
    if (r.success) {
      hideShortcut = r.hideShortcut || '';
      immShortcut  = r.immersiveShortcut || '';
      codeHide.textContent = hideShortcut || '未设置';
      codeImm.textContent  = immShortcut  || '未设置';
    }
  }).catch(function () {
    codeHide.textContent = '加载失败';
    codeImm.textContent  = '加载失败';
  });

  function showErr(m) { errText.textContent = m; errMsg.classList.add('show'); }
  function clearErr()  { errMsg.classList.remove('show'); }

  // ── 通用捕获 ──
  function startCapture(target) {
    if (activeTarget) return;
    activeTarget = target;
    var codeEl = target === 'hide' ? codeHide : codeImm;
    var btnEl  = target === 'hide' ? capHide : capImm;
    codeEl.textContent = '请按键…';
    codeEl.classList.add('capturing');
    btnEl.textContent = '🔴';
    btnEl.classList.add('capturing');
    clearErr();
    document.addEventListener('keydown', onKey, { capture: true });
  }

  function stopCapture(shortcut) {
    if (!activeTarget) return;
    var codeEl = activeTarget === 'hide' ? codeHide : codeImm;
    var btnEl  = activeTarget === 'hide' ? capHide : capImm;
    document.removeEventListener('keydown', onKey, true);
    activeTarget = null;
    codeEl.classList.remove('capturing');
    btnEl.classList.remove('capturing');
    btnEl.textContent = '🎯 捕获';
    if (shortcut) {
      if (activeTarget === 'hide') hideShortcut = shortcut;
      else immShortcut = shortcut;
      codeEl.textContent = shortcut;
    } else {
      codeEl.textContent = (activeTarget === 'hide' ? hideShortcut : immShortcut) || '未设置';
    }
    activeTarget = null;
  }

  function onKey(e) {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { stopCapture(null); return; }
    var mods = [];
    if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
    if (e.shiftKey) mods.push('Shift');
    if (e.altKey) mods.push('Alt');
    var k = e.key;
    if (['Control','Meta','Shift','Alt'].indexOf(k) >= 0) return;
    var sc = mods.concat(k.length === 1 ? k.toUpperCase() : k).join('+');
    stopCapture(sc);
  }

  capHide.addEventListener('click', function () { startCapture('hide'); });
  capImm.addEventListener('click',  function () { startCapture('imm'); });
  capHide.addEventListener('keydown', function (e) { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); startCapture('hide'); } });
  capImm.addEventListener('keydown',  function (e) { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); startCapture('imm'); } });

  // ── 保存 ──
  function doSave() {
    if (!hideShortcut) { showErr('请设置隐藏窗口快捷键'); return; }
    if (!immShortcut)  { showErr('请设置沉浸模式快捷键'); return; }
    api.setShortcut(hideShortcut, immShortcut).then(function (r) {
      if (r.success) { api.close({ hide: hideShortcut, immersive: immShortcut }); }
      else { showErr(r.error || '保存失败'); }
    }).catch(function (e) { showErr(e.message || '未知错误'); });
  }
  document.getElementById('saveBtn').addEventListener('click', doSave);
  document.getElementById('saveBtn').addEventListener('keydown', function (e) { if (e.key==='Enter') { e.preventDefault(); doSave(); } });

  function doCancel() { api.close(null); }
  document.getElementById('cancelBtn').addEventListener('click', doCancel);
  document.getElementById('cancelBtn').addEventListener('keydown', function (e) { if (e.key==='Enter') { e.preventDefault(); doCancel(); } });

  document.addEventListener('keydown', function (e) { if (e.key==='Escape') { e.stopPropagation(); doCancel(); } }, true);
})();
</script>
</body>
</html>`;

// ── 模块导出 ──────────────────────────────────────────────────
export const ShortcutDialog = {
  open(): Promise<{ hide: string; immersive: string } | null> {
    return new Promise((resolve) => {
      pendingResolve = resolve;
      ipcMain.removeAllListeners('dialog-close');

      if (shortcutDialog && !shortcutDialog.isDestroyed()) {
        shortcutDialog.focus();
        shortcutDialog.show();
        _bindClose();
        return;
      }

      let preloadPath = path.join(__dirname, 'preload/index.js');
      if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

      let iconPath = path.join(__dirname, '../../resources/icon.png');
      if (!fs.existsSync(iconPath)) iconPath = path.join(process.cwd(), 'resources/icon.png');

      shortcutDialog = new BrowserWindow({
        width: 440,
        height: 320,
        resizable: false, fullscreenable: false,
        minimizable: false, maximizable: false,
        modal: true,
        parent: BrowserWindow.getFocusedWindow() ?? undefined,
        alwaysOnTop: true, frame: true,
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

function _bindClose() {
  ipcMain.once('dialog-close', (_event, result: { hide: string; immersive: string } | null) => {
    const resolve = pendingResolve;
    pendingResolve = null;
    if (shortcutDialog && !shortcutDialog.isDestroyed()) shortcutDialog.close();
    resolve?.(result);
  });
}
