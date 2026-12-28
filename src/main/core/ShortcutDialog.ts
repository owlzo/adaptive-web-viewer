// src/main/core/ShortcutDialog.ts
import { BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './Logger';
import { createDialogWindow, resolvePreload } from './DialogWindow';

let shortcutDialog: BrowserWindow | null = null;
let pendingResolve: ((result: { hide: string; immersive: string } | null) => void) | null = null;

// ── 双行内联 HTML ────────────────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>快捷键设置</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f5f7;
    --card: #ffffff;
    --text: #1d1d1f;
    --muted: #6e6e73;
    --border: rgba(0,0,0,.1);
    --accent: #007aff;
    --danger: #ff3b30;
    --input-bg: #ffffff;
    --shadow: 0 8px 30px rgba(0,0,0,.08);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1e1e1e;
      --card: #2c2c2e;
      --text: #f5f5f7;
      --muted: #a1a1a6;
      --border: rgba(255,255,255,.12);
      --accent: #0a84ff;
      --danger: #ff453a;
      --input-bg: #3a3a3c;
      --shadow: 0 8px 30px rgba(0,0,0,.4);
    }
  }
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { height:100%; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    background: var(--bg);
    color: var(--text);
    display: flex; align-items: center; justify-content: center;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .card { width: 400px; background: var(--card); border-radius: 12px; box-shadow: var(--shadow); padding: 24px 24px 18px; border: 1px solid var(--border); }
  .card h2 { font-size: 16px; font-weight: 600; line-height: 21px; letter-spacing: -0.1px; color: var(--text); margin-bottom: 18px; text-align: center; }
  .row-shortcut { display:flex; align-items:center; gap:10px; margin-bottom:12px; }
  .row-shortcut .label { width:70px; font-size:13px; color: var(--text); font-weight:500; flex-shrink:0; }
  .row-shortcut code {
    flex:1; display:block; padding:8px 10px; background: var(--input-bg);
    border:1px solid var(--border); border-radius:7px;
    font-family: "SF Mono", "Fira Code", "Consolas", monospace;
    font-size:13px; color: var(--accent); text-align:center;
    min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
    transition:border-color .2s, box-shadow .2s;
    height:32px; line-height:15px;
  }
  .row-shortcut code.capturing { border-color: var(--danger); box-shadow: 0 0 0 3px rgba(255,59,48,.2); }
  .btn-cap {
    width:72px; height:32px; border:none; border-radius:7px;
    font-size:13px; font-weight:600; cursor:pointer; transition:all .2s;
    background: var(--accent); color:#fff;
    flex-shrink:0; outline:none;
  }
  .btn-cap:hover { filter: brightness(1.08); }
  .btn-cap:focus-visible { box-shadow: 0 0 0 3px rgba(0,122,255,.35); }
  .btn-cap.capturing { background: var(--danger); }
  .err-msg { display:none; font-size:12px; color: var(--danger); text-align:center; margin-bottom:8px; }
  .err-msg.show { display:block; }
  .row { display:flex; gap:10px; margin-top:16px; }
  .row .btn { flex:1; }
  .btn { display:block; width:100%; height:32px; border:none; border-radius:7px; font-size:13px; font-weight:500; cursor:pointer; transition:all .15s; outline:none; font-family: inherit; }
  .btn:focus-visible { box-shadow: 0 0 0 3px rgba(0,122,255,.35); }
  .btn-save { background: var(--accent); color:#fff; }
  .btn-save:hover { filter: brightness(1.08); }
  .btn-cancel { background: rgba(128,128,128,.14); color: var(--text); }
  .btn-cancel:hover { background: rgba(128,128,128,.24); }
  .hint { text-align:center; font-size:11px; line-height:15px; color: var(--muted); margin-top:12px; }
</style>
</head>
<body>
<div class="card">
  <h2>快捷键设置</h2>

  <div class="row-shortcut">
    <span class="label">隐藏窗口</span>
    <code id="codeHide">加载中…</code>
    <button class="btn-cap" id="capHide" tabindex="0">捕获</button>
  </div>

  <div class="row-shortcut">
    <span class="label">沉浸模式</span>
    <code id="codeImm">加载中…</code>
    <button class="btn-cap" id="capImm" tabindex="0">捕获</button>
  </div>

  <div class="err-msg" id="errMsg"><span id="errText"></span></div>

  <div class="row">
    <button class="btn btn-cancel" id="cancelBtn" tabindex="0">取消</button>
    <button class="btn btn-save"   id="saveBtn"   tabindex="0">保存</button>
  </div>

  <p class="hint">点击「捕获」后按组合键自动识别 · 需要至少一个修饰键 · Esc 关闭</p>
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
  var activeTarget = null;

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

  function startCapture(target) {
    if (activeTarget) return;
    activeTarget = target;
    var codeEl = target === 'hide' ? codeHide : codeImm;
    var btnEl  = target === 'hide' ? capHide : capImm;
    codeEl.textContent = '请按键…';
    codeEl.classList.add('capturing');
    btnEl.textContent = '…';
    btnEl.classList.add('capturing');
    clearErr();
    document.addEventListener('keydown', onKey, { capture: true });
  }

  function stopCapture(shortcut) {
    if (!activeTarget) return;
    var target = activeTarget;
    var codeEl = target === 'hide' ? codeHide : codeImm;
    var btnEl  = target === 'hide' ? capHide : capImm;
    document.removeEventListener('keydown', onKey, true);
    activeTarget = null;
    codeEl.classList.remove('capturing');
    btnEl.classList.remove('capturing');
    btnEl.textContent = '捕获';
    if (shortcut) {
      if (target === 'hide') hideShortcut = shortcut;
      else immShortcut = shortcut;
      codeEl.textContent = shortcut;
    } else {
      codeEl.textContent = (target === 'hide' ? hideShortcut : immShortcut) || '未设置';
    }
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
    // 强制要求至少一个修饰键，或使用功能键
    var isFunctionKey = /^F([1-9]|1[0-2])$/.test(k);
    if (mods.length === 0 && !isFunctionKey) {
      showErr('需要至少一个修饰键（Ctrl / Shift / Alt）');
      return;
    }
    var sc = mods.concat(k.length === 1 ? k.toUpperCase() : k).join('+');
    stopCapture(sc);
  }

  capHide.addEventListener('click', function () { startCapture('hide'); });
  capImm.addEventListener('click',  function () { startCapture('imm'); });
  capHide.addEventListener('keydown', function (e) { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); startCapture('hide'); } });
  capImm.addEventListener('keydown',  function (e) { if (e.key==='Enter'||e.key===' ') { e.preventDefault(); startCapture('imm'); } });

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

      shortcutDialog = createDialogWindow({
        width: 440,
        height: 320,
        title: '快捷键设置 — Adaptive Web Viewer',
        preload: resolvePreload('dialog'),
        html: HTML,
      });

      shortcutDialog.on('closed', () => {
        shortcutDialog = null;
        pendingResolve = null;
      });

      _bindClose();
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
