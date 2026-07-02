// src/renderer/App.tsx — v2.1.0 纯标题栏 + 展开搜索
import React, { useState, useEffect } from 'react';
import './App.css';

const App: React.FC = () => {
  const [currentUrl, setCurrentUrl] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isForcePage, setIsForcePage] = useState(true);
  const [isImmersive, setIsImmersive] = useState(false);
  const [currentShortcut, setCurrentShortcut] = useState('未设置');
  const [canGoBack, setCanGoBack] = useState(false); // 🆕

  // ── 同步视图状态 ──
  useEffect(() => {
    window.electron?.setViewMode?.({ isExpanded, isImmersive });
  }, [isExpanded, isImmersive]);

  // ── 初始化监听 ──
  useEffect(() => {
    const api = window.electron;
    if (!api) return;
    api.onToggleSearchBar(() => {
      setIsExpanded(p => {
        const next = !p;
        window.electron?.setViewMode?.({ isExpanded: next, isImmersive: isImmersive });
        return next;
      });
    });
    api.onAlwaysOnTopChanged(s => setIsPinned(s));
    api.onForceSinglePageChanged?.(s => setIsForcePage(s));
    api.onImmersiveModeChanged?.(s => { setIsImmersive(s); if (s) setIsExpanded(false); });
    api.getHideShortcut().then(r => { if (r.success) setCurrentShortcut(r.shortcut || '未设置'); });
  }, []);

  // ── 导航 ──
  const doNavigate = async (target?: string) => {
    const dest = (target ?? currentUrl).trim();
    if (!dest) return;
    const full = /^https?:\/\//i.test(dest) ? dest : `https://${dest}`;
    try {
      await window.electron.navigateTo(full);
      setCurrentUrl(full);
      setIsExpanded(false);
    } catch { /* ignore */ }
  };

  // ── 按钮行为 ──
  const handleHome       = () => window.electron.navigateHome();
  const handleShortcut   = async () => {
    const r = await window.electron.openShortcutDialog?.();
    if (r?.shortcut) setCurrentShortcut(r.shortcut);
  };
  const handleTogglePin  = () => window.electron.toggleAlwaysOnTop?.();
  const handleToggleForce = () => window.electron.toggleForceSinglePage?.();
  const handleMinimize   = () => window.electron.minimizeWindow?.();
  const handleClose      = () => window.electron.closeWindow?.();
  const refreshCanGoBack  = async () => {
    const r = await window.electron.canGoBack?.();
    if (r) setCanGoBack(r.canGoBack);
  };

  // 导航后刷新后退状态
  const doNavigateWrapped = async (target?: string) => {
    await doNavigate(target);
    setTimeout(refreshCanGoBack, 300); // 等 did-finish-load 更新历史栈
  };

  if (isImmersive) return null;

  return (
    <div className="app-container">
      <div className={`top-container ${isExpanded ? 'expanded' : ''}`}>
        <div className="title-bar">
          <div className="drag-region">
            <span className="app-title">Adaptive Viewer</span>
          </div>
          <div className="window-controls">
            <button onClick={async () => {
              const r = await window.electron.getCurrentUrl();
              if (r?.url) setCurrentUrl(r.url);
              refreshCanGoBack();
              window.electron.setViewMode?.({ isExpanded: true, isImmersive: false });
              requestAnimationFrame(() => setIsExpanded(true));
            }} className="control-btn icon-only" title="展开搜索">🔍</button>
            <button onClick={async () => {
              await window.electron.navigateBack?.();
              setTimeout(refreshCanGoBack, 300);
            }} className="control-btn icon-only" title="后退">◀</button>
            <button onClick={handleHome}     className="control-btn icon-only" title="主页">🏠</button>
            <button onClick={handleShortcut} className="control-btn icon-only" title="快捷键">⌨</button>
            <button onClick={handleMinimize} className="control-btn icon-only" title="最小化">─</button>
            <button onClick={handleClose}    className="control-btn icon-only close-btn" title="关闭">✕</button>
          </div>
        </div>

        {isExpanded ? (
          <div className="search-area">
            <div className="tool-btns">
              <button className={`action-btn icon-btn ${isForcePage ? 'active-mode' : ''}`}
                onClick={handleToggleForce} title={isForcePage ? "单页：开" : "单页：关"}>
                {isForcePage ? '🔗' : '🌏'}
              </button>
              <button className={`action-btn icon-btn ${isPinned ? 'active-pin' : ''}`}
                onClick={handleTogglePin} title={isPinned ? "取消置顶" : "置顶"}>
                {isPinned ? '📌' : '📍'}
              </button>
            </div>
            <input type="text" value={currentUrl}
              onChange={e => setCurrentUrl(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') doNavigateWrapped(); }}
              placeholder="当前网址…" className="url-input" autoFocus
            />
            <button onClick={() => doNavigateWrapped()} className="action-btn go-btn">Go</button>
          </div>
        ) : null}
        {isExpanded && (
          <div className="collapse-trigger" onClick={() => {
            window.electron.setViewMode?.({ isExpanded: false, isImmersive: isImmersive });
            requestAnimationFrame(() => setIsExpanded(false));
          }} title="收起">▲</div>
        )}
      </div>
    </div>
  );
};

export default App;
