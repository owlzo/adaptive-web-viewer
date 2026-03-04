// src/main/core/ShortcutDialog.ts
import { BrowserWindow, ipcMain } from 'electron';
import path from 'path';

let shortcutDialog: BrowserWindow | null = null;
let resolvePromise: ((result: string | null) => void) | null = null;

const HTML_CONTENT = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      padding: 20px;
      background: #f5f5f5;
      user-select: none;
    }
    .container { text-align: center; }
    h2 { color: #333; margin-bottom: 20px; font-size: 18px; }
    .current {
      background: #e7f5ff;
      padding: 10px;
      border-radius: 6px;
      margin-bottom: 20px;
      font-family: monospace;
      color: #007bff;
    }
    input {
      width: 100%;
      padding: 12px;
      border: 2px solid #ddd;
      border-radius: 8px;
      font-size: 14px;
      font-family: monospace;
      text-align: center;
      margin-bottom: 10px;
      cursor: default;
    }
    .hint { font-size: 12px; color: #888; margin-bottom: 20px; }
    .buttons { display: flex; gap: 10px; justify-content: center; }
    button {
      padding: 10px 24px;
      border: none;
      border-radius: 6px;
      font-size: 14px;
      cursor: pointer;
      transition: all 0.2s;
    }
    .btn-save { background: #007bff; color: white; }
    .btn-save:hover { background: #0056b3; }
    .btn-cancel { background: #e0e0e0; color: #333; }
    .btn-cancel:hover { background: #d0d0d0; }
    .btn-capture {
      background: linear-gradient(135deg, #667eea, #764ba2);
      color: white;
      width: 100%;
      margin-bottom: 10px;
    }
    .btn-capture.capturing {
      background: linear-gradient(135deg, #f093fb, #f5576c);
      animation: pulse 1s infinite;
    }
    @keyframes pulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.02); }
    }
  </style>
</head>
<body>
  <div class="container">
    <h2>⌨️ 设置全局隐藏快捷键</h2>
    <div class="current">当前：<span id="currentShortcut">加载中...</span></div>
    <input type="text" id="shortcutInput" placeholder="点击下面按钮开始捕获" readonly />
    <button class="btn-capture" id="captureBtn">🎯 点击开始按键捕获</button>
    <div class="hint">支持组合：Ctrl+H / Ctrl+Shift+H / Alt+Ctrl+H</div>
    <div class="buttons">
      <button class="btn-save" id="saveBtn">保存</button>
      <button class="btn-cancel" id="cancelBtn">取消</button>
    </div>
  </div>
  <script>
    const { ipcRenderer } = require('electron');

    const input = document.getElementById('shortcutInput');
    const captureBtn = document.getElementById('captureBtn');
    const saveBtn = document.getElementById('saveBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    const currentSpan = document.getElementById('currentShortcut');

    let isCapturing = false;
    let capturedShortcut = '';

    // 获取当前快捷键
    ipcRenderer.invoke('dialog-get-current-shortcut').then(result => {
      if (result.success) {
        const shortcut = result.shortcut || '未设置';
        currentSpan.textContent = shortcut;
        capturedShortcut = shortcut === '未设置' ? '' : shortcut;
      }
    }).catch(err => {
      console.error('Error:', err);
      currentSpan.textContent = '加载失败';
    });

    // 按键捕获
    captureBtn.addEventListener('click', () => {
      if (isCapturing) return;
      isCapturing = true;
      captureBtn.classList.add('capturing');
      captureBtn.textContent = '🔴 请按下快捷键组合...';
      input.value = '请按键...';

      const handleKeyDown = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const modifiers = [];
        if (e.ctrlKey || e.metaKey) modifiers.push('CommandOrControl');
        if (e.shiftKey) modifiers.push('Shift');
        if (e.altKey) modifiers.push('Alt');

        const key = e.key;
        if (!['Control', 'Meta', 'Shift', 'Alt'].includes(key)) {
          const shortcut = [...modifiers, key.length === 1 ? key.toUpperCase() : key].join('+');
          capturedShortcut = shortcut;
          input.value = shortcut;
          isCapturing = false;
          captureBtn.classList.remove('capturing');
          captureBtn.textContent = '🎯 点击开始按键捕获';
          document.removeEventListener('keydown', handleKeyDown, true);
        }
      };

      document.addEventListener('keydown', handleKeyDown, { capture: true });
    });

    // 保存
    saveBtn.addEventListener('click', () => {
      const shortcut = capturedShortcut.trim();
      if (!shortcut) {
        alert('请先设置快捷键');
        return;
      }
      ipcRenderer.invoke('dialog-set-shortcut', shortcut).then(result => {
        if (result.success) {
          ipcRenderer.send('dialog-close', shortcut);
        } else {
          alert('设置失败：' + (result.error || '未知错误'));
        }
      }).catch(err => {
        alert('设置失败：' + err.message);
      });
    });

    // 取消
    cancelBtn.addEventListener('click', () => {
      ipcRenderer.send('dialog-close', null);
    });

    // ESC 关闭
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ipcRenderer.send('dialog-close', null);
      }
    }, { capture: true });
  </script>
</body>
</html>
`;

export const ShortcutDialog = {
  open(): Promise<string | null> {
    return new Promise((resolve) => {
      resolvePromise = resolve;

      if (shortcutDialog) {
        shortcutDialog.focus();
        shortcutDialog.show();
        return;
      }

      shortcutDialog = new BrowserWindow({
        width: 450,
        height: 320,
        resizable: false,
        fullscreenable: false,
        minimizable: false,
        maximizable: false,
        modal: true,
        parent: BrowserWindow.getFocusedWindow() || undefined,
        alwaysOnTop: true,
        frame: true,
        title: '设置快捷键',
        webPreferences: {
          nodeIntegration: true,
          contextIsolation: false,
        },
      });

      // 加载 HTML 内容
      shortcutDialog.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML_CONTENT));

      // 监听关闭消息
      ipcMain.once('dialog-close', (_, shortcut: string | null) => {
        resolve(shortcut);
        setTimeout(() => {
          shortcutDialog?.close();
        }, 100);
      });

      // 清理
      shortcutDialog.on('closed', () => {
        shortcutDialog = null;
        resolvePromise = null;
      });
    });
  }
};
