// src/main/scripts/homePage.ts
// 主页内联 HTML — 加载到 WebContentsView 中，不经过 React 渲染进程
// 视觉规范参考 macOS HIG（浅/深色语义色、8pt 间距、12px 卡片圆角）

export const homePageHTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>主页</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f5f7;
    --card: #ffffff;
    --card-2: #f2f2f7;
    --text: #1d1d1f;
    --muted: #6e6e73;
    --border: rgba(0,0,0,.08);
    --accent: #007aff;
    --accent-hover: #0066d6;
    --danger: #ff3b30;
    --shadow: 0 4px 16px rgba(0,0,0,.06);
    --shadow-lg: 0 12px 40px rgba(0,0,0,.1);
    --hover: rgba(0,0,0,.04);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1e1e1e;
      --card: #2c2c2e;
      --card-2: #3a3a3c;
      --text: #f5f5f7;
      --muted: #a1a1a6;
      --border: rgba(255,255,255,.1);
      --accent: #0a84ff;
      --accent-hover: #409cff;
      --danger: #ff453a;
      --shadow: 0 4px 16px rgba(0,0,0,.3);
      --shadow-lg: 0 12px 40px rgba(0,0,0,.5);
      --hover: rgba(255,255,255,.06);
    }
  }
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { min-height:100%; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    background: var(--bg);
    color: var(--text);
    display: flex; align-items: center; justify-content: center;
    min-height: 100vh;
    padding: 48px 24px;
    -webkit-font-smoothing: antialiased;
    user-select: none;
  }
  .center { width: 640px; max-width: 100%; text-align: center; }
  .logo {
    font-size: 28px; font-weight: 600; line-height: 34px; letter-spacing: -0.3px;
    color: var(--text);
    margin-bottom: 28px;
  }
  .logo-sub { font-size: 13px; font-weight: 400; color: var(--muted); margin-top: 6px; letter-spacing: 0; }
  .search {
    display:flex; align-items:center;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    overflow:hidden;
    transition: box-shadow .2s, border-color .2s;
  }
  .search:focus-within { box-shadow: 0 0 0 3px rgba(0,122,255,.25), var(--shadow); border-color: var(--accent); }
  .search svg { margin-left: 14px; color: var(--muted); flex-shrink: 0; }
  .search input {
    flex:1; height: 46px; padding: 0 12px; border:none; outline:none;
    font-size: 15px; line-height: 20px; background: transparent; color: var(--text);
    font-family: inherit; user-select: text;
  }
  .search input::placeholder { color: var(--muted); }
  .search button {
    width: 46px; height: 46px; border:none; background: transparent;
    color: var(--accent); cursor:pointer; display:flex; align-items:center; justify-content:center;
    transition: background .15s;
  }
  .search button:hover { background: var(--hover); }
  .bookmarks {
    margin-top: 24px; text-align:left;
    background: var(--card); border-radius: 12px;
    border: 1px solid var(--border);
    box-shadow: var(--shadow);
    padding: 8px;
    max-height: 360px; overflow-y: auto;
  }
  .bookmarks-title {
    font-size: 11px; line-height: 15px; color: var(--muted); font-weight: 600;
    letter-spacing: .5px; text-transform: uppercase; padding: 8px 10px 6px;
  }
  .bm-item {
    display:flex; align-items:center; gap: 10px;
    padding: 9px 10px; border-radius: 8px; cursor:pointer;
    transition: background .15s;
  }
  .bm-item:hover { background: var(--hover); }
  .bm-avatar {
    width: 28px; height: 28px; border-radius: 7px; flex-shrink: 0;
    background: var(--card-2);
    display:flex; align-items:center; justify-content:center;
    color: var(--muted); font-size: 12px; font-weight: 600;
    overflow: hidden;
  }
  .bm-avatar img { width: 100%; height: 100%; object-fit: cover; }
  .bm-text { flex:1; min-width: 0; }
  .bm-alias { font-size: 13px; line-height: 18px; font-weight: 500; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bm-url  { font-size: 11px; line-height: 15px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bm-actions { display:flex; gap: 2px; opacity: 0; transition: opacity .15s; }
  .bm-item:hover .bm-actions { opacity: 1; }
  .bm-edit, .bm-remove {
    width: 26px; height: 26px; border:none; background: transparent; border-radius: 6px;
    font-size: 14px; cursor:pointer; color: var(--muted);
    display:flex; align-items:center; justify-content:center;
    transition: background .15s, color .15s;
  }
  .bm-edit:hover { background: var(--hover); color: var(--accent); }
  .bm-remove:hover { background: rgba(255,59,48,.12); color: var(--danger); }
  .bm-add {
    margin-top: 4px; padding: 10px; cursor:pointer; color: var(--accent); font-size: 13px;
    font-weight: 500; border-top: 1px solid var(--border);
    text-align:center; border-radius: 8px; transition: background .15s;
    display:flex; align-items:center; justify-content:center; gap: 6px;
  }
  .bm-add:hover { background: var(--hover); }
  .bm-empty { padding: 18px 0; text-align:center; color: var(--muted); font-size: 13px; }
  .bookmarks::-webkit-scrollbar { width: 6px; }
  .bookmarks::-webkit-scrollbar-thumb { background: rgba(128,128,128,.4); border-radius: 3px; }
</style>
</head>
<body>
<div class="center">
  <div class="logo">Adaptive Viewer<div class="logo-sub">输入网址或搜索内容，回车即达</div></div>
  <div class="search">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
    <input type="text" id="urlInput" placeholder="搜索或输入网址…" autofocus />
    <button id="goBtn" title="前往" aria-label="前往">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>
    </button>
  </div>
  <div class="bookmarks" id="bookmarksPanel">
    <div class="bookmarks-title">收藏夹</div>
    <div id="bmList"><div class="bm-empty">加载中…</div></div>
    <div class="bm-add" id="bmAdd">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      添加收藏
    </div>
  </div>
</div>
<script>
(function () {
  var api = window.awv;
  var input = document.getElementById('urlInput');
  var goBtn = document.getElementById('goBtn');
  var bmList = document.getElementById('bmList');
  var bmAdd = document.getElementById('bmAdd');

  function go(url) {
    var dest = (url || input.value).trim();
    if (!dest) return;
    if (api && api.navigate) api.navigate(dest);
  }
  goBtn.addEventListener('click', function () { go(); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });

  function esc(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function initial(alias) {
    var c = (alias || '?').trim().charAt(0);
    return c ? c.toUpperCase() : '?';
  }

  function renderBookmarks(list) {
    if (!list || list.length === 0) {
      bmList.innerHTML = '<div class="bm-empty">暂无收藏，点击下方添加</div>';
      return;
    }
    var html = '';
    list.forEach(function (b, i) {
      html += '<div class="bm-item" data-url="' + esc(b.url) + '">' +
        '<span class="bm-avatar">' + esc(initial(b.alias)) + '</span>' +
        '<span class="bm-text">' +
          '<div class="bm-alias">' + esc(b.alias) + '</div>' +
          '<div class="bm-url">' + esc(b.url) + '</div>' +
        '</span>' +
        '<span class="bm-actions">' +
          '<button class="bm-edit" data-idx="' + i + '" title="编辑" aria-label="编辑">✎</button>' +
          '<button class="bm-remove" data-idx="' + i + '" title="删除" aria-label="删除">×</button>' +
        '</span>' +
      '</div>';
    });
    bmList.innerHTML = html;

    Array.prototype.forEach.call(bmList.querySelectorAll('.bm-item'), function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.closest('.bm-actions')) return;
        go(el.dataset.url);
      });
    });
    Array.prototype.forEach.call(bmList.querySelectorAll('.bm-edit'), function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        api.editBookmark(parseInt(btn.dataset.idx)).then(function () { refresh(); });
      });
    });
    Array.prototype.forEach.call(bmList.querySelectorAll('.bm-remove'), function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        api.removeBookmark(parseInt(btn.dataset.idx)).then(function () { refresh(); });
      });
    });
  }

  function refresh() {
    api.getBookmarks().then(function (r) {
      if (r.success) renderBookmarks(r.bookmarks);
    });
  }

  bmAdd.addEventListener('click', function () {
    api.openBookmarkDialog().then(function () { refresh(); });
  });

  refresh();
})();
</script>
</body>
</html>`;
