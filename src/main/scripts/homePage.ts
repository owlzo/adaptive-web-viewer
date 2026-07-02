// src/main/scripts/homePage.ts
// 主页内联 HTML — 加载到 BrowserView 中，不经过 React 渲染进程

export const homePageHTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: linear-gradient(135deg, #f5f7fa 0%, #e4e9f0 100%);
    display: flex; align-items: center; justify-content: center;
    height: 100vh; overflow: hidden; user-select: none;
  }
  .center { width:600px; max-width:92%; text-align:center; }
  .logo {
    font-size:48px; font-weight:700; color:#2c3e50;
    margin-bottom:36px; letter-spacing:-0.5px;
  }
  .search {
    display:flex; gap:0; box-shadow:0 6px 24px rgba(0,0,0,.12);
    border-radius:14px; overflow:hidden;
  }
  .search input {
    flex:1; padding:18px 24px; border:none; outline:none;
    font-size:20px; background:#fff; color:#2c3e50;
  }
  .search input::placeholder { color:#b0b8c1; }
  .search button {
    width:64px; border:none; background:linear-gradient(135deg,#667eea,#764ba2);
    color:#fff; font-size:26px; cursor:pointer; font-weight:bold;
    transition:opacity .2s;
  }
  .search button:hover { opacity:.9; }
  .bookmarks {
    margin-top:40px; text-align:left;
    background:#fff; border-radius:12px; padding:16px 20px;
    box-shadow:0 2px 16px rgba(0,0,0,.08);
    max-height:300px; overflow-y:auto;
  }
  .bookmarks-title {
    font-size:14px; color:#8e99a4; font-weight:600;
    text-transform:uppercase; letter-spacing:1px; margin-bottom:12px;
  }
  .bm-item {
    display:flex; align-items:center; justify-content:space-between;
    padding:12px 14px; border-radius:10px; cursor:pointer;
    transition:background .15s;
  }
  .bm-item:hover { background:#f0f2f5; }
  .bm-alias { font-size:16px; font-weight:600; color:#2c3e50; flex:1; }
  .bm-actions { display:flex; gap:2px; margin-left:8px; }
  .bm-edit, .bm-remove {
    background:none; border:none; font-size:16px; cursor:pointer;
    padding:2px 6px; transition:color .15s; color:#ccc;
  }
  .bm-edit:hover { color:#4f6ef7; }
  .bm-remove:hover { color:#f5576c; }
  .bm-url  { font-size:12px; color:#8e99a4; margin-left:10px; display:none; }
  .bm-add {
    padding:12px 14px; cursor:pointer; color:#4f6ef7; font-size:15px;
    font-weight:600; border-top:1px solid #f0f2f5; margin-top:6px;
    text-align:center; border-radius:0 0 10px 10px; transition:background .15s;
  }
  .bm-add:hover { background:#eef1ff; }
  .bm-empty { padding:10px 0; text-align:center; color:#8e99a4; font-size:14px; }
  .bookmarks::-webkit-scrollbar { width:5px; }
  .bookmarks::-webkit-scrollbar-thumb { background:#d0d5dd; border-radius:3px; }
</style>
</head>
<body>
<div class="center">
  <div class="logo">Adaptive Viewer</div>
  <div class="search">
    <input type="text" id="urlInput" placeholder="输入网址后按 Enter…" autofocus />
    <button id="goBtn">→</button>
  </div>
  <div class="bookmarks" id="bookmarksPanel">
    <div class="bookmarks-title">收藏夹</div>
    <div id="bmList"><div class="bm-empty">加载中…</div></div>
    <div class="bm-add" id="bmAdd">+ 添加收藏</div>
  </div>
</div>
<script>
(function () {
  var api = window.homeAPI;
  var input = document.getElementById('urlInput');
  var goBtn = document.getElementById('goBtn');
  var bmList = document.getElementById('bmList');
  var bmAdd = document.getElementById('bmAdd');

  function go(url) {
    var dest = (url || input.value).trim();
    if (!dest) return;
    if (!/^https?:\\/\\//i.test(dest)) dest = 'https://' + dest;
    api.navigate(dest);
  }
  goBtn.addEventListener('click', function () { go(); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });

  function renderBookmarks(list) {
    if (!list || list.length === 0) {
      bmList.innerHTML = '<div class="bm-empty">暂无收藏，点击下方添加</div>';
      return;
    }
    var html = '';
    list.forEach(function (b, i) {
      html += '<div class="bm-item" data-url="' + b.url + '">' +
        '<span class="bm-alias">' + esc(b.alias) + '</span>' +
        '<span class="bm-actions">' +
        '<button class="bm-edit" data-idx="' + i + '">✎</button>' +
        '<button class="bm-remove" data-idx="' + i + '">&times;</button>' +
        '</span></div>';
    });
    bmList.innerHTML = html;

    // 点击别名跳转
    [].forEach.call(bmList.querySelectorAll('.bm-item'), function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.closest('.bm-actions')) return;
        go(el.dataset.url);
      });
    });
    // 编辑
    [].forEach.call(bmList.querySelectorAll('.bm-edit'), function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        api.editBookmark(parseInt(btn.dataset.idx)).then(function () { refresh(); });
      });
    });
    // 删除
    [].forEach.call(bmList.querySelectorAll('.bm-remove'), function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        api.removeBookmark(parseInt(btn.dataset.idx)).then(function () { refresh(); });
      });
    });
  }

  function esc(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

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
