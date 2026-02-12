// src/renderer/App.tsx
import React, { useState, KeyboardEvent, useEffect } from 'react';
import './App.css';

const App: React.FC = () => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isForcePage, setIsForcePage] = useState(true);

  // 🟢 沉浸模式状态
  const [isImmersive, setIsImmersive] = useState(false);

  // 1. 同步高度给主进程
  useEffect(() => {
    if (window.electron && window.electron.setViewMode) {
      window.electron.setViewMode({ isExpanded, isImmersive });
    }
  }, [isExpanded, isImmersive]);

  // 2. 监听器
  useEffect(() => {
    if (window.electron) {
      window.electron.onToggleSearchBar(() => setIsExpanded(p => !p));
      window.electron.onAlwaysOnTopChanged((s) => setIsPinned(s));
      window.electron.onForceSinglePageChanged &&
      window.electron.onForceSinglePageChanged((s) => setIsForcePage(s));

      // 🟢 监听沉浸模式切换
      window.electron.onImmersiveModeChanged &&
      window.electron.onImmersiveModeChanged((s) => {
        setIsImmersive(s);
        // 如果进入沉浸模式，强制收起搜索框
        if (s) setIsExpanded(false);
      });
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

  // 🟢 窗口控制
  const handleMinimize = () => window.electron?.minimizeWindow();
  const handleClose = () => window.electron?.closeWindow();

  // 如果是沉浸模式，直接返回 null (隐藏所有 UI)，只显示 Webview
  // 注意：app-container 还需要保留以防万一，或者直接隐藏
  if (isImmersive) {
    return null;
  }

  return (
    <div className="app-container">

      {/* 🟢 顶部容器：包含标题栏(常驻) + 搜索栏(可展开) */}
      <div className={`top-container ${isExpanded ? 'expanded' : ''}`}>

        {/* 🟢 1. 自定义标题栏 (32px) - 负责拖拽和窗口控制 */}
        <div className="title-bar">
            {/* 拖拽区域 */}
            <div className="drag-region">
                <span className="app-title">Adaptive Viewer</span>
            </div>

            {/* 窗口控制按钮 */}
            <div className="window-controls">
                <button onClick={handleMinimize} className="control-btn min-btn" title="最小化">
                    ─
                </button>
                <button onClick={handleClose} className="control-btn close-btn-main" title="隐藏/关闭">
                    ✕
                </button>
            </div>
        </div>

        {/* 🟢 2. 搜索操作区 (展开时显示) */}
        {isExpanded ? (
           <div className="search-area">
             {/* 功能按钮组 */}
             <div className="tool-btns">
                <button
                    className={`action-btn icon-btn ${isForcePage ? 'active-mode' : ''}`}
                    onClick={handleToggleForce}
                    title={isForcePage ? "单页模式: 开" : "单页模式: 关"}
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
           // 收起时，点击标题栏空白处不能展开了(因为是拖拽区)，需要一个专门的按钮?
           // 或者保留之前的 handle-bar 逻辑?
           // 优化：在标题栏放一个 "🔍" 按钮来展开
           <div className="expand-trigger" onClick={() => setIsExpanded(true)} title="展开搜索">
              🔍
           </div>
        )}

        {/* 展开时的关闭按钮放在搜索区里面比较挤，或者放在标题栏? */}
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