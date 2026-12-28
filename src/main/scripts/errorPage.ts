// src/main/scripts/errorPage.ts
// 加载失败错误页（内联 HTML，遵循 macOS 视觉语言）

export interface ErrorPageParams {
  url: string;
  code: number;
  description: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function errorPageHTML({ url, code, description }: ErrorPageParams): string {
  const safeUrl = escapeHtml(url || '未知地址');
  const safeDesc = escapeHtml(description || '无法访问此页面');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>无法访问此页面</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f5f7;
    --card: #ffffff;
    --text: #1d1d1f;
    --muted: #6e6e73;
    --border: rgba(0,0,0,.08);
    --accent: #007aff;
    --shadow: 0 8px 30px rgba(0,0,0,.08);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1e1e1e;
      --card: #2c2c2e;
      --text: #f5f5f7;
      --muted: #a1a1a6;
      --border: rgba(255,255,255,.1);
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
    padding: 24px;
    -webkit-font-smoothing: antialiased;
  }
  .card {
    width: 420px; max-width: 100%;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    padding: 32px 28px 24px;
    text-align: center;
  }
  .icon {
    width: 52px; height: 52px;
    margin: 0 auto 16px;
    border-radius: 50%;
    background: rgba(255,59,48,.12);
    color: #ff3b30;
    display: flex; align-items: center; justify-content: center;
    font-size: 26px;
    font-weight: 600;
  }
  h1 {
    font-size: 17px; font-weight: 600; line-height: 22px;
    letter-spacing: -0.2px;
    margin-bottom: 8px;
  }
  p {
    font-size: 13px; line-height: 18px; color: var(--muted);
    margin-bottom: 4px;
    word-break: break-all;
  }
  .url {
    font-size: 12px; color: var(--muted);
    margin: 12px 0 20px;
    padding: 8px 10px;
    background: rgba(128,128,128,.1);
    border-radius: 6px;
    word-break: break-all;
    font-family: "SF Mono", "Consolas", monospace;
  }
  .actions { display: flex; gap: 10px; }
  button {
    flex: 1;
    height: 32px;
    border-radius: 7px;
    border: none;
    font-size: 13px; font-weight: 500;
    cursor: pointer;
    transition: all .15s;
    font-family: inherit;
  }
  .primary {
    background: var(--accent);
    color: #fff;
  }
  .primary:hover { filter: brightness(1.08); }
  .secondary {
    background: rgba(128,128,128,.14);
    color: var(--text);
  }
  .secondary:hover { background: rgba(128,128,128,.24); }
  .code {
    margin-top: 16px;
    font-size: 11px; color: var(--muted);
    font-family: "SF Mono", "Consolas", monospace;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="icon">!</div>
    <h1>无法访问此页面</h1>
    <p>${safeDesc}</p>
    <div class="url">${safeUrl}</div>
    <div class="actions">
      <button class="secondary" id="homeBtn">返回主页</button>
      <button class="primary" id="retryBtn">重新加载</button>
    </div>
    <div class="code">错误代码：${code}</div>
  </div>
<script>
(function () {
  var api = window.awv;
  document.getElementById('retryBtn').addEventListener('click', function () {
    if (api && api.retry) api.retry();
  });
  document.getElementById('homeBtn').addEventListener('click', function () {
    if (api && api.home) api.home();
  });
})();
</script>
</body>
</html>`;
}
