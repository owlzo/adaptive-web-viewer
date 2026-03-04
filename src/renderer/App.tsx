// src/renderer/App.tsx
import React, { useState, KeyboardEvent, useEffect } from 'react';
import './App.css';

const App: React.FC = () => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isForcePage, setIsForcePage] = useState(true);
  const [isImmersive, setIsImmersive] = useState(false);
  const [currentShortcut, setCurrentShortcut] = useState('未设置');

  // 同步高度给主进程
  useEffect(() => {
    if (window.electron?.setViewMode) {
      window.electron.setViewMode({ isExpanded, isImmersive });
    }
  }, [isExpanded, isImmersive]);

  // 监听器
  useEffect(() => {
    if (window.electron) {
      window.electron.onToggleSearchBar(() => setIsExpanded(p => !p));
      window.electron.onAlwaysOnTopChanged((s) => setIsPinned(s));
      window.electron.onForceSinglePageChanged?.((s) => setIsForcePage(s));
      window.electron.onImmersiveModeChanged?.((s) => {
        setIsImmersive(s);
        if (s) setIsExpanded(false);
      });
      loadCurrentShortcut();
    }
  }, []);

  const loadCurrentShortcut = async () => {
    try {
      const result = await window.electron.getHideShortcut();
      if (result.success) {
        setCurrentShortcut(result.shortcut || '未设置');
      }
    } catch (err) {
      console.error('Failed to load shortcut:', err);
    }
  };

  const handleNavigate = async () => {
    let target = url.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
    setIsLoading(true);
    try {
      await window.electron.navigateTo(target);
      setIsExpanded(false);
    } catch (err) { console.error(err); } finally { setIsLoading(false); }
  };

  const handleTogglePin = () => window.electron?.toggleAlwaysOnTop?.();
  const handleToggleForce = () => window.electron?.toggleForceSinglePage?.();
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') handleNavigate(); };
  const handleMinimize = () => window.electron?.minimizeWindow();
  const handleClose = () => window.electron?.closeWindow();

  // 快捷键设置 - 使用原生对话框
  const handleOpenShortcutModal = async () => {
    try {
      const result = await window.electron.openShortcutDialog();
      if (result && result.shortcut) {
        setCurrentShortcut(result.shortcut);
      }
    } catch (err) {
      console.error('Error opening shortcut dialog:', err);
    }
  };

  // 沉浸模式下隐藏 UI
  if (isImmersive) {
    return null;
  }

  return (
    <div className="app-container">
      <div className={`top-container ${isExpanded ? 'expanded' : ''}`}>
        <div className="title-bar">
          <div className="drag-region">
            <span className="app-title">Adaptive Viewer</span>
          </div>
          <div className="window-controls">
            <button onClick={handleOpenShortcutModal} className="control-btn shortcut-btn" title="设置隐藏快捷键">
              ⌨
            </button>
            <button onClick={handleMinimize} className="control-btn min-btn" title="最小化">
              ─
            </button>
            <button onClick={handleClose} className="control-btn close-btn-main" title="隐藏/关闭">
              ✕
            </button>
          </div>
        </div>

        {isExpanded ? (
          <div className="search-area">
            <div className="tool-btns">
              <button
                className={`action-btn icon-btn ${isForcePage ? 'active-mode' : ''}`}
                onClick={handleToggleForce}
                title={isForcePage ? "单页模式：开" : "单页模式：关"}
              >
                {isForcePage ? '🔗' : '🌏'}
              </button>
              <button
                className={`action-btn icon-btn ${isPinned ? 'active-pin' : ''}`}
                onClick={handleTogglePin}
                title={isPinned ? "取消置顶" : "置顶"}
              >
                {isPinned ? '📌' : '📍'}
              </button>
            </div>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="输入网址..."
              className="url-input"
              autoFocus
            />
            <button onClick={handleNavigate} className="action-btn go-btn">Go</button>
          </div>
        ) : (
          <div className="expand-trigger" onClick={() => setIsExpanded(true)} title="展开搜索">
            🔍
          </div>
        )}

        {isExpanded && (
          <div className="collapse-trigger" onClick={() => setIsExpanded(false)} title="收起搜索">
            ▲
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
