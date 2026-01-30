// src/renderer/App.tsx
import React, { useState, KeyboardEvent, useEffect } from 'react';
import './App.css';

const App: React.FC = () => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isForcePage, setIsForcePage] = useState(true);

  useEffect(() => {
    if (window.electron && window.electron.setViewMode) {
      window.electron.setViewMode(isExpanded);
    }
  }, [isExpanded]);

  useEffect(() => {
    if (window.electron) {
      window.electron.onToggleSearchBar(() => setIsExpanded(p => !p));
      window.electron.onAlwaysOnTopChanged((s) => setIsPinned(s));
      window.electron.onForceSinglePageChanged &&
      window.electron.onForceSinglePageChanged((s) => setIsForcePage(s));
    }
  }, []);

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

  const handleTogglePin = () => window.electron?.toggleAlwaysOnTop && window.electron.toggleAlwaysOnTop();
  const handleToggleForce = () => window.electron?.toggleForceSinglePage && window.electron.toggleForceSinglePage();
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') handleNavigate(); };

  return (
    <div className="app-container">

      {/* 顶部搜索栏 */}
      <div className={`top-bar ${isExpanded ? 'expanded' : 'collapsed'}`}>
        {isExpanded ? (
          <div className="input-area">

            {/* 🟢 1. 强制单页开关 (放回顶部) */}
            <button
                className={`action-btn icon-btn ${isForcePage ? 'active-mode' : ''}`}
                onClick={handleToggleForce}
                title={isForcePage ? "当前页强制打开: 开启" : "当前页强制打开: 关闭 (允许跳转浏览器)"}
            >
                {isForcePage ? '🔗' : '🌏'}
            </button>

            {/* 🟢 2. 置顶开关 (放回顶部) */}
            <button
                className={`action-btn icon-btn ${isPinned ? 'active-pin' : ''}`}
                onClick={handleTogglePin}
                title={isPinned ? "取消置顶" : "窗口置顶"}
            >
                {isPinned ? '📌' : '📍'}
            </button>

            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="输入网址..."
              className="url-input"
              autoFocus
            />
            <button onClick={handleNavigate} className="action-btn go-btn">
                {isLoading ? '...' : 'Go'}
            </button>
            <button onClick={() => setIsExpanded(false)} className="action-btn close-btn">×</button>
          </div>
        ) : (
          <div className="handle-bar" onClick={() => setIsExpanded(true)} title="展开搜索">
              <div className="handle-indicator"></div>
          </div>
        )}
      </div>

      {/* 🔴 删除了 side-bar 部分，界面回归纯净 */}

    </div>
  );
};

export default App;