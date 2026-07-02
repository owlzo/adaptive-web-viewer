// src/main/core/BookmarkDialog.ts
import { BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';

let dialog: BrowserWindow | null = null;
let pendingResolve: ((result: { url: string; alias: string } | null) => void) | null = null;

const HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  :root {
    --primary: #4f6ef7; --primary-hover: #3b5de7; --danger: #f5576c;
    --bg: #f0f2f5; --card: #fff; --text: #2c3e50; --muted: #8e99a4;
    --border: #e2e6ea; --radius: 10px; --shadow: 0 8px 30px rgba(0,0,0,.08);
  }
  * { margin:0; padding:0; box-sizing:border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    background: var(--bg); display: flex; align-items: center; justify-content: center;
    height: 100vh; user-select: none; -webkit-app-region: no-drag;
  }
  .card { width:400px; background:var(--card); border-radius:var(--radius); box-shadow:var(--shadow); padding:28px 24px 20px; }
  .card h2 { font-size:17px; font-weight:600; color:var(--text); margin-bottom:20px; text-align:center; }
  .field { margin-bottom:14px; }
  .field label { display:block; font-size:13px; color:var(--muted); margin-bottom:5px; }
  .field input { width:100%; padding:10px 12px; border:2px solid var(--border); border-radius:8px; font-size:14px; outline:none; transition:border-color .2s; }
  .field input:focus { border-color:var(--primary); }
  .field input.error { border-color:var(--danger); }
  .field .err { display:none; font-size:12px; color:var(--danger); margin-top:4px; }
  .field .err.show { display:block; }
  .btn { display:block; width:100%; padding:11px 0; border:none; border-radius:8px; font-size:14px; font-weight:600; cursor:pointer; transition:all .2s; outline:none; }
  .btn:focus-visible { box-shadow:0 0 0 3px rgba(79,110,247,.35); }
  .row { display:flex; gap:10px; margin-top:6px; } .row .btn { flex:1; }
  .btn-save { background:var(--primary); color:#fff; } .btn-save:hover { background:var(--primary-hover); }
  .btn-cancel { background:#e9ecef; color:var(--text); } .btn-cancel:hover { background:#dee2e6; }
</style>
</head>
<body>
<div class="card">
  <h2>⭐ <span id="dlgTitle">添加收藏</span></h2>
  <div class="field">
    <label>网址</label>
    <input type="text" id="urlInput" placeholder="https://example.com" />
    <div class="err" id="urlErr">请输入有效网址</div>
  </div>
  <div class="field">
    <label>别名</label>
    <input type="text" id="aliasInput" placeholder="我的常用网站" />
    <div class="err" id="aliasErr">请输入别名</div>
  </div>
  <div class="row">
    <button class="btn btn-cancel" id="cancelBtn">取消</button>
    <button class="btn btn-save"   id="saveBtn">保存</button>
  </div>
</div>
<script>
(function () {
  var api = window.bookmarkAPI;
  var urlInput = document.getElementById('urlInput');
  var aliasInput = document.getElementById('aliasInput');
  var dlgTitle = document.getElementById('dlgTitle');
  var editIndex = -1;

  // 检查是否由 executeJavaScript 预设了编辑模式
  if (window.__bookmarkEditIndex != null) {
    editIndex = window.__bookmarkEditIndex;
    dlgTitle.textContent = '编辑收藏';
  }

  api.getCurrentUrl().then(function (r) { if (r && r.url && !urlInput.value) urlInput.value = r.url; });

  function showErr(id) { document.getElementById(id).classList.add('show'); urlInput.classList.add('error'); }
  function clearErr() { ['urlErr','aliasErr'].forEach(function(id){document.getElementById(id).classList.remove('show');}); urlInput.classList.remove('error'); aliasInput.classList.remove('error'); }

  function doSave() {
    clearErr();
    var url = urlInput.value.trim(), alias = aliasInput.value.trim(), ok = true;
    if (!url || !/^https?:\\/\\//i.test(url)) { showErr('urlErr'); ok = false; }
    if (!alias) { showErr('aliasErr'); ok = false; }
    if (!ok) return;
    var saveFn = editIndex >= 0 ? api.update(editIndex, url, alias) : api.save(url, alias);
    saveFn.then(function (r) {
      if (r.success) api.close({url:url,alias:alias,index:editIndex});
      else showErr('urlErr');
    }).catch(function () { showErr('urlErr'); });
  }

  document.getElementById('saveBtn').addEventListener('click', doSave);
  document.getElementById('cancelBtn').addEventListener('click', function () { api.close(null); });
  document.addEventListener('keydown', function (e) { if (e.key==='Escape') { e.stopPropagation(); api.close(null); } }, true);
  urlInput.focus();
})();
</script>
</body>
</html>`;

export const BookmarkDialog = {
  /**
   * @param currentUrl  预填网址（新增模式）
   * @param editData    编辑模式：传入已有数据 {index, url, alias}
   */
  open(currentUrl?: string, editData?: { index: number; url: string; alias: string }): Promise<{ url: string; alias: string; index?: number } | null> {
    return new Promise((resolve) => {
      pendingResolve = resolve;
      ipcMain.removeAllListeners('bookmark-close');

      if (dialog && !dialog.isDestroyed()) {
        dialog.focus(); dialog.show();
        if (editData) {
          dialog.webContents.executeJavaScript(`
            document.getElementById('dlgTitle').textContent = '编辑收藏';
            document.getElementById('urlInput').value = ${JSON.stringify(editData.url)};
            document.getElementById('aliasInput').value = ${JSON.stringify(editData.alias)};
            window.__bookmarkEditIndex = ${editData.index};
          `).catch(() => {});
        } else if (currentUrl) {
          dialog.webContents.executeJavaScript(`
            if (!document.getElementById('urlInput').value) {
              document.getElementById('urlInput').value = ${JSON.stringify(currentUrl)};
            }
          `).catch(() => {});
        }
        _bindClose();
        return;
      }

      let preloadPath = path.join(__dirname, 'preload/index.js');
      if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

      dialog = new BrowserWindow({
        width: 440, height: 340,
        resizable: false, fullscreenable: false,
        minimizable: false, maximizable: false,
        modal: true,
        parent: BrowserWindow.getFocusedWindow() ?? undefined,
        alwaysOnTop: true, frame: true,
        title: '添加收藏',
        webPreferences: {
          preload: preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
        },
      });

      dialog.removeMenu();
      dialog.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));
      dialog.webContents.on('did-finish-load', () => {
        if (editData) {
          dialog?.webContents.executeJavaScript(`
            document.getElementById('dlgTitle').textContent = '编辑收藏';
            document.getElementById('urlInput').value = ${JSON.stringify(editData.url)};
            document.getElementById('aliasInput').value = ${JSON.stringify(editData.alias)};
            window.__bookmarkEditIndex = ${editData.index};
          `).catch(() => {});
        } else if (currentUrl) {
          dialog?.webContents.executeJavaScript(`
            if (!document.getElementById('urlInput').value) {
              document.getElementById('urlInput').value = ${JSON.stringify(currentUrl)};
            }
          `).catch(() => {});
        }
      });

      _bindClose();
      dialog.on('closed', () => { dialog = null; pendingResolve = null; });
    });
  }
};

function _bindClose() {
  ipcMain.once('bookmark-close', (_event, result) => {
    var resolve = pendingResolve; pendingResolve = null;
    if (dialog && !dialog.isDestroyed()) dialog.close();
    resolve?.(result);
  });
}
