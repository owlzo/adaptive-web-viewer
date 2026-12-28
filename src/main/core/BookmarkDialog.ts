// src/main/core/BookmarkDialog.ts
import { BrowserWindow, ipcMain } from 'electron';
import { createDialogWindow, resolvePreload } from './DialogWindow';

let dialog: BrowserWindow | null = null;
let pendingResolve: ((result: { url: string; alias: string; index?: number } | null) => void) | null = null;

const HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>收藏</title>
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
  .field { margin-bottom: 14px; }
  .field label { display:block; font-size: 12px; line-height: 16px; color: var(--muted); margin-bottom: 5px; }
  .field input {
    width:100%; height: 32px; padding: 0 10px;
    background: var(--input-bg);
    border: 1px solid var(--border); border-radius: 7px;
    font-size: 13px; color: var(--text); outline:none;
    transition: border-color .2s, box-shadow .2s;
    font-family: inherit;
  }
  .field input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(0,122,255,.2); }
  .field input.error { border-color: var(--danger); }
  .field .err { display:none; font-size:12px; color: var(--danger); margin-top:4px; }
  .field .err.show { display:block; }
  .row { display:flex; gap:10px; margin-top: 16px; }
  .row .btn { flex:1; }
  .btn { display:block; width:100%; height: 32px; border:none; border-radius: 7px; font-size: 13px; font-weight: 500; cursor:pointer; transition: all .15s; outline:none; font-family: inherit; }
  .btn:focus-visible { box-shadow: 0 0 0 3px rgba(0,122,255,.35); }
  .btn-save { background: var(--accent); color:#fff; }
  .btn-save:hover { filter: brightness(1.08); }
  .btn-cancel { background: rgba(128,128,128,.14); color: var(--text); }
  .btn-cancel:hover { background: rgba(128,128,128,.24); }
</style>
</head>
<body>
<div class="card">
  <h2 id="dlgTitle">添加收藏</h2>
  <div class="field">
    <label for="urlInput">网址</label>
    <input type="text" id="urlInput" placeholder="https://example.com" />
    <div class="err" id="urlErr">请输入有效网址</div>
  </div>
  <div class="field">
    <label for="aliasInput">别名</label>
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

  if (window.__bookmarkEditIndex != null) {
    editIndex = window.__bookmarkEditIndex;
    dlgTitle.textContent = '编辑收藏';
  }

  api.getCurrentUrl().then(function (r) { if (r && r.url && !urlInput.value) urlInput.value = r.url; });

  function showErr(id) { document.getElementById(id).classList.add('show'); }
  function clearErr() {
    ['urlErr','aliasErr'].forEach(function(id){document.getElementById(id).classList.remove('show');});
    urlInput.classList.remove('error'); aliasInput.classList.remove('error');
  }

  function doSave() {
    clearErr();
    var url = urlInput.value.trim(), alias = aliasInput.value.trim(), ok = true;
    if (!url || !/^https?:\\/\\//i.test(url)) { showErr('urlErr'); urlInput.classList.add('error'); ok = false; }
    if (!alias) { showErr('aliasErr'); aliasInput.classList.add('error'); ok = false; }
    if (!ok) return;
    var saveFn = editIndex >= 0 ? api.update(editIndex, url, alias) : api.save(url, alias);
    saveFn.then(function (r) {
      if (r.success) api.close({url:url,alias:alias,index:editIndex});
      else { showErr('urlErr'); urlInput.classList.add('error'); }
    }).catch(function () { showErr('urlErr'); urlInput.classList.add('error'); });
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

      const fill = (target: BrowserWindow) => {
        if (editData) {
          target.webContents.executeJavaScript(`
            document.getElementById('dlgTitle').textContent = '编辑收藏';
            document.getElementById('urlInput').value = ${JSON.stringify(editData.url)};
            document.getElementById('aliasInput').value = ${JSON.stringify(editData.alias)};
            window.__bookmarkEditIndex = ${editData.index};
          `).catch(() => {});
        } else if (currentUrl) {
          target.webContents.executeJavaScript(`
            if (!document.getElementById('urlInput').value) {
              document.getElementById('urlInput').value = ${JSON.stringify(currentUrl)};
            }
          `).catch(() => {});
        }
      };

      if (dialog && !dialog.isDestroyed()) {
        dialog.focus();
        dialog.show();
        fill(dialog);
        _bindClose();
        return;
      }

      dialog = createDialogWindow({
        width: 440,
        height: 360,
        title: editData ? '编辑收藏' : '添加收藏',
        preload: resolvePreload('dialog'),
        html: HTML,
      });

      dialog.webContents.on('did-finish-load', () => {
        if (dialog) fill(dialog);
      });

      dialog.on('closed', () => { dialog = null; pendingResolve = null; });
      _bindClose();
    });
  }
};

function _bindClose() {
  ipcMain.once('bookmark-close', (_event, result) => {
    const resolve = pendingResolve;
    pendingResolve = null;
    if (dialog && !dialog.isDestroyed()) dialog.close();
    resolve?.(result);
  });
}
