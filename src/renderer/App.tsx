// src/renderer/App.tsx
import React, { useState, KeyboardEvent, useEffect } from 'react';
import './App.css';

const App: React.FC = () => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  // 🟢 新增：记录是否置顶的状态
  const [isPinned, setIsPinned] = useState(false);
  // 同步高度给主进程
  useEffect(() => {
    if (window.electron && window.electron.setViewMode) {
      window.electron.setViewMode(isExpanded);
    }
  }, [isExpanded]);

  // 监听快捷键
  useEffect(() => {
    if (window.electron && window.electron.onToggleSearchBar) {
      window.electron.onToggleSearchBar(() => {
        setIsExpanded(prev => !prev);
      });
    }
  }, []);

  // 🟢 新增：监听置顶状态变化
  useEffect(() => {
    if (window.electron && window.electron.onAlwaysOnTopChanged) {
      window.electron.onAlwaysOnTopChanged((newState: boolean) => {
        setIsPinned(newState);
      });
    }
  }, []);
  const handleTogglePin = () => {
    if (window.electron && window.electron.toggleAlwaysOnTop) {
      window.electron.toggleAlwaysOnTop();
    }
  };
  const handleNavigate = async () => {
    let target = url.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) target = `https://${target}`;

    setIsLoading(true);
    try {
      await window.electron.navigateTo(target);
      setIsExpanded(false); // 成功后自动收起
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleNavigate();
  };

return (
    <div className={`control-container ${isExpanded ? 'expanded' : 'collapsed'}`}>

      {isExpanded && (
        <div className="input-area">
          {/* 🟢 新增：图钉按钮 */}
          <button
            onClick={handleTogglePin}
            className={`action-btn pin-btn ${isPinned ? 'active' : ''}`}
            title={isPinned ? "取消置顶" : "窗口置顶"}
          >
            {/* 这里用 Emoji 代替图标，简单直接 */}
            {isPinned ? '📌' : '📍'}
          </button>

          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="输入网址..."
            className="url-input"
            autoFocus
          />
          <button onClick={handleNavigate} className="action-btn go-btn">Go</button>

          <button
            onClick={() => setIsExpanded(false)}
            className="action-btn close-btn"
          >
            ×
          </button>
        </div>
      )}

      {!isExpanded && (
        <div
          className="handle-bar"
          onClick={() => setIsExpanded(true)}
          title="点击展开"
        >
           <div className="handle-indicator"></div>
        </div>
      )}

    </div>
  );
};

export default App;