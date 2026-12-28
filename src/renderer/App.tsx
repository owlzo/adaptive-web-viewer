// src/renderer/App.tsx — v3.0.0 macOS 风格浏览器界面
// 设计规范来源：Apple HIG（Toolbars / Windows / Color / Typography / Materials / Dark Mode / Search fields）
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  NavArrowLeft, NavArrowRight, Refresh, Search, Home, Star, Settings,
  Pin, PinSolid, Minus, Maximize, Xmark, Trash, EditPencil,
  Check, InfoCircle, Download, ZoomIn, ZoomOut,
} from 'iconoir-react';
import './App.css';
import type { ViewState, AppSettings, Bookmark, DownloadEvent } from '../vite-env';

const DEFAULT_STATE: ViewState = {
  url: '',
  title: '',
  favicon: '',
  canGoBack: false,
  canGoForward: false,
  isLoading: false,
  isHome: true,
  isImmersive: false,
  zoomPercent: 100,
  userZoom: 1,
  scaleMode: 'adaptive',
};

const DEFAULT_SETTINGS: AppSettings = {
  scaleMode: 'adaptive',
  designWidth: 1920,
  searchEngine: 'bing',
  forceSinglePage: true,
  alwaysOnTop: false,
  hideShortcut: 'CommandOrControl+H',
  immersiveShortcut: 'CommandOrControl+I',
};

type Sheet = 'none' | 'settings' | 'bookmarks' | 'about';

interface DownloadItem {
  filename: string;
  state: string;
  received: number;
  total: number;
  savePath?: string;
  done: boolean;
}

const App: React.FC = () => {
  const api = window.electron;

  const [view, setView] = useState<ViewState>(DEFAULT_STATE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [addressValue, setAddressValue] = useState('');
  const [addressFocused, setAddressFocused] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [findResult, setFindResult] = useState({ activeMatchOrdinal: 0, matches: 0 });
  const [sheet, setSheet] = useState<Sheet>('none');
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [showDownloads, setShowDownloads] = useState(false);
  const [zoomHud, setZoomHud] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [bmUrl, setBmUrl] = useState('');
  const [bmAlias, setBmAlias] = useState('');
  const [editingBm, setEditingBm] = useState<number | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const addressRef = useRef<HTMLInputElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const hudTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // ── 初始化：状态 / 设置 / 监听 ──
  useEffect(() => {
    if (!api) return;

    api.onViewState((s) => {
      setView(s);
      // 地址栏未聚焦时跟随页面导航
      setAddressValue((prev) => {
        if (document.activeElement === addressRef.current) return prev;
        return s.url.startsWith('data:') ? '' : s.url;
      });
    });

    api.onWindowStateChanged((s) => setIsMaximized(s.isMaximized));

    api.onImmersiveModeChanged((isImmersive) => {
      setView((v) => ({ ...v, isImmersive }));
      if (isImmersive) setSheet('none');
    });

    api.onAlwaysOnTopChanged((isPinned) => {
      setSettings((s) => ({ ...s, alwaysOnTop: isPinned }));
    });

    api.onForceSinglePageChanged((isForce) => {
      setSettings((s) => ({ ...s, forceSinglePage: isForce }));
    });

    api.onZoomChanged((r) => {
      setZoomHud(r.percent);
      if (hudTimer.current) window.clearTimeout(hudTimer.current);
      hudTimer.current = window.setTimeout(() => setZoomHud(null), 900);
    });

    api.onFindResult((r) => setFindResult(r));

    api.onDownloadEvent((evt: DownloadEvent) => {
      setDownloads((list) => {
        const next = [...list];
        const idx = next.findIndex((d) => d.filename === evt.data.filename);
        if (evt.type === 'started') {
          next.unshift({
            filename: evt.data.filename,
            state: 'progressing',
            received: 0,
            total: evt.data.total ?? 0,
            done: false,
          });
        } else if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            state: evt.data.state ?? next[idx].state,
            received: evt.data.received ?? next[idx].received,
            total: evt.data.total ?? next[idx].total,
            savePath: evt.data.savePath ?? next[idx].savePath,
            done: evt.type === 'done',
          };
        }
        return next;
      });
    });

    api.onFocusAddressBar(() => {
      addressRef.current?.focus();
      addressRef.current?.select();
    });

    api.onToggleFindBar(() => {
      setFindOpen((open) => {
        const next = !open;
        if (next) window.setTimeout(() => findRef.current?.focus(), 50);
        else api.stopFindInPage();
        return next;
      });
    });

    api.getSettings().then((r) => {
      if (r.success && r.settings) setSettings(r.settings);
    });
  }, [api]);

  // ── 视图高度同步：查找栏开关 ──
  useEffect(() => {
    api?.setViewMode?.({ isImmersive: view.isImmersive, isFindOpen: findOpen });
  }, [api, view.isImmersive, findOpen]);

  // ── 面板/下载弹层打开时隐藏原生网页视图，避免覆盖在 React 界面之上 ──
  useEffect(() => {
    api?.setOverlayOpen?.(sheet !== 'none' || showDownloads);
  }, [api, sheet, showDownloads]);

  // 应用启动后请求一次当前地址（主进程初始 emit 可能早于 React 挂载）
  useEffect(() => {
    api.getCurrentUrl().then((r) => {
      if (r.success && r.url && !r.url.startsWith('data:')) setAddressValue(r.url);
    });
  }, [api]);

  // 打开设置时同步最新设置
  useEffect(() => {
    if (sheet === 'settings') {
      api.getSettings().then((r) => {
        if (r.success && r.settings) setSettings(r.settings);
      });
    }
    if (sheet === 'bookmarks') {
      api.bookmarkGetAll().then((r) => {
        if (r.success) setBookmarks(r.bookmarks);
      });
    }
  }, [sheet, api]);

  // 点击遮罩关闭面板
  useEffect(() => {
    if (sheet === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheet('none');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  // ── 导航 ──
  const navigate = async () => {
    const text = addressValue.trim();
    if (!text) return;
    const r = await api.navigateTo(text);
    if (r?.success) {
      addressRef.current?.blur();
    } else if (r?.error) {
      showToast(r.error === 'Invalid URL' ? '无法识别的地址' : r.error);
    }
  };

  const openBookmark = async (b: Bookmark) => {
    setSheet('none');
    await api.navigateTo(b.url);
  };

  // ── 设置保存 ──
  const patchSettings = async (patch: Record<string, unknown>) => {
    setSettings((s) => ({ ...s, ...patch } as AppSettings));
    await api.setSettings(patch);
  };

  const saveDesignWidth = async () => {
    const w = Number(settings.designWidth);
    if (!Number.isFinite(w) || w < 640 || w > 3840) {
      showToast('设计宽度需在 640–3840 之间');
      return;
    }
    await patchSettings({ designWidth: Math.round(w) });
    setSettingsSaved(true);
    window.setTimeout(() => setSettingsSaved(false), 1400);
  };

  // ── 收藏管理 ──
  const submitBookmark = async () => {
    const url = bmUrl.trim();
    const alias = bmAlias.trim();
    if (!url || !alias) {
      showToast('请填写网址和别名');
      return;
    }
    const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    if (editingBm != null) {
      await api.bookmarkUpdate(editingBm, full, alias);
    } else {
      // 打开原生收藏对话框（会预填网址），由用户确认保存
      await api.openBookmarkDialog(full);
    }
    const r = await api.bookmarkGetAll();
    if (r.success) setBookmarks(r.bookmarks);
    setBmUrl('');
    setBmAlias('');
    setEditingBm(null);
  };

  const removeBookmark = async (index: number) => {
    await api.bookmarkRemove(index);
    const r = await api.bookmarkGetAll();
    if (r.success) setBookmarks(r.bookmarks);
  };

  // ── 查找 ──
  const doFind = (forward: boolean) => {
    if (!findText.trim()) {
      api.stopFindInPage();
      setFindResult({ activeMatchOrdinal: 0, matches: 0 });
      return;
    }
    api.findInPage(findText, { forward, findNext: true });
  };

  // ── 沉浸模式 ──
  if (view.isImmersive) {
    return (
      <>
        {toast && <div className="toast">{toast}</div>}
        {zoomHud != null && <div className="zoom-hud">{zoomHud}%</div>}
      </>
    );
  }

  const currentHost = (() => {
    try {
      return new URL(view.url).host;
    } catch (e) {
      return '';
    }
  })();

  return (
    <div className="app-root">
      {/* ── 工具栏（52px，参考 macOS 工具栏） ── */}
      <header className="toolbar" onDoubleClick={() => api.toggleMaximizeWindow()}>
        {/* 交通灯按钮（macOS 窗口控制，16px 圆点，8px 间距） */}
        <div className="traffic-lights" onDoubleClick={(e) => e.stopPropagation()}>
          <button className="tl tl-close" onClick={() => api.closeWindow()} aria-label="关闭" title="关闭">
            <Xmark width={10} height={10} strokeWidth={2.4} />
          </button>
          <button className="tl tl-min" onClick={() => api.minimizeWindow()} aria-label="最小化" title="最小化">
            <Minus width={10} height={10} strokeWidth={2.4} />
          </button>
          <button
            className="tl tl-max"
            onClick={() => api.toggleMaximizeWindow()}
            aria-label={isMaximized ? '还原' : '最大化'}
            title={isMaximized ? '还原' : '最大化'}
          >
            <Maximize width={10} height={10} strokeWidth={2.4} />
          </button>
        </div>

        {/* 导航按钮组 */}
        <div className="nav-group">
          <button
            className="icon-btn"
            disabled={!view.canGoBack}
            onClick={() => api.navigateBack()}
            aria-label="后退"
            title="后退 (Alt+←)"
          >
            <NavArrowLeft width={18} height={18} strokeWidth={1.7} />
          </button>
          <button
            className="icon-btn"
            disabled={!view.canGoForward}
            onClick={() => api.navigateForward()}
            aria-label="前进"
            title="前进 (Alt+→)"
          >
            <NavArrowRight width={18} height={18} strokeWidth={1.7} />
          </button>
          <button
            className="icon-btn"
            onClick={() => (view.isLoading ? api.stopLoading() : api.reload())}
            aria-label={view.isLoading ? '停止' : '重新加载'}
            title={view.isLoading ? '停止' : '重新加载 (Ctrl+R)'}
          >
            {view.isLoading
              ? <Xmark width={17} height={17} strokeWidth={1.7} />
              : <Refresh width={17} height={17} strokeWidth={1.7} />}
          </button>
        </div>

        {/* 标题（居中，参考 macOS 工具栏标题） */}
        <div className="toolbar-title" title={view.title}>
          {view.isHome ? 'Adaptive Viewer' : (view.title || currentHost || '新标签页')}
        </div>

        {/* 右侧操作组 */}
        <div className="actions-group">
          <button className="icon-btn" onClick={() => setSheet('bookmarks')} aria-label="收藏夹" title="收藏夹">
            <Star width={17} height={17} strokeWidth={1.7} />
          </button>
          <button className="icon-btn" onClick={() => setSheet('settings')} aria-label="设置" title="设置">
            <Settings width={17} height={17} strokeWidth={1.7} />
          </button>
          <button
            className={`icon-btn ${settings.alwaysOnTop ? 'active' : ''}`}
            onClick={() => api.toggleAlwaysOnTop()}
            aria-label={settings.alwaysOnTop ? '取消置顶' : '置顶'}
            title={settings.alwaysOnTop ? '取消置顶' : '置顶'}
          >
            {settings.alwaysOnTop
              ? <PinSolid width={17} height={17} />
              : <Pin width={17} height={17} strokeWidth={1.7} />}
          </button>
          <button className="icon-btn" onClick={() => setSheet('about')} aria-label="关于" title="关于">
            <InfoCircle width={17} height={17} strokeWidth={1.7} />
          </button>
        </div>
      </header>

      {/* ── 地址栏行（44px，参考 macOS 搜索框/地址栏） ── */}
      <div className="address-row">
        <button className="icon-btn home-btn" onClick={() => api.navigateHome()} aria-label="主页" title="主页">
          <Home width={17} height={17} strokeWidth={1.7} />
        </button>
        <div className={`address-field ${addressFocused ? 'focused' : ''}`}>
          {view.isLoading
            ? <span className="address-spinner" aria-hidden="true" />
            : <Search width={15} height={15} strokeWidth={1.8} className="address-icon" />}
          <input
            ref={addressRef}
            type="text"
            value={addressValue}
            onChange={(e) => setAddressValue(e.target.value)}
            onFocus={(e) => { setAddressFocused(true); e.target.select(); }}
            onBlur={() => setAddressFocused(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') navigate();
              if (e.key === 'Escape') {
                addressRef.current?.blur();
                if (!view.isHome) setAddressValue(view.url);
              }
            }}
            placeholder="搜索或输入网址"
            spellCheck={false}
            autoComplete="off"
            aria-label="地址栏"
          />
          {addressValue && (
            <button
              className="address-clear"
              onClick={() => { setAddressValue(''); addressRef.current?.focus(); }}
              aria-label="清空"
            >
              <Xmark width={12} height={12} strokeWidth={2.2} />
            </button>
          )}
        </div>
        <div className="address-actions">
          <button className="icon-btn" onClick={() => { setFindOpen(true); window.setTimeout(() => findRef.current?.focus(), 50); }} aria-label="页内查找" title="页内查找 (Ctrl+F)">
            <Search width={16} height={16} strokeWidth={1.7} />
          </button>
          <button className="icon-btn" onClick={() => api.zoomOut()} aria-label="缩小" title="缩小 (Ctrl+-)">
            <ZoomOut width={16} height={16} strokeWidth={1.7} />
          </button>
          <span className="zoom-percent" title="当前缩放">{view.zoomPercent}%</span>
          <button className="icon-btn" onClick={() => api.zoomIn()} aria-label="放大" title="放大 (Ctrl+=)">
            <ZoomIn width={16} height={16} strokeWidth={1.7} />
          </button>
          <div className="download-wrap">
            <button
              className="icon-btn"
              onClick={() => setShowDownloads((s) => !s)}
              aria-label="下载"
              title="下载"
            >
              <Download width={16} height={16} strokeWidth={1.7} />
              {downloads.some((d) => !d.done) && <span className="dot-badge" />}
            </button>
            {showDownloads && (
              <div className="download-panel">
                <div className="panel-header">下载</div>
                {downloads.length === 0 && <div className="panel-empty">暂无下载</div>}
                {downloads.map((d, i) => (
                  <div className="download-item" key={i}>
                    <div className="download-info">
                      <div className="download-name">{d.filename}</div>
                      <div className="download-status">
                        {d.done
                          ? (d.state === 'completed' ? '已完成' : d.state === 'cancelled' ? '已取消' : '已中断')
                          : d.total > 0
                            ? `${Math.round((d.received / d.total) * 100)}%`
                            : '下载中…'}
                      </div>
                    </div>
                    {d.savePath && (
                      <button className="mini-btn" onClick={() => api.showItemInFolder(d.savePath!)} title="在文件夹中显示">
                        显示
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 页内查找栏（40px） ── */}
      {findOpen && (
        <div className="find-bar">
          <div className="find-field">
            <Search width={14} height={14} strokeWidth={1.8} className="address-icon" />
            <input
              ref={findRef}
              type="text"
              value={findText}
              onChange={(e) => {
                setFindText(e.target.value);
                api.findInPage(e.target.value, { forward: true, findNext: false });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') doFind(!e.shiftKey);
                if (e.key === 'Escape') { setFindOpen(false); api.stopFindInPage(); }
              }}
              placeholder="在页面中查找"
              spellCheck={false}
              aria-label="在页面中查找"
            />
            <span className="find-count">
              {findResult.matches > 0 ? `${findResult.activeMatchOrdinal}/${findResult.matches}` : ''}
            </span>
            <button className="find-nav" onClick={() => doFind(false)} aria-label="上一个" title="上一个 (Shift+Enter)">
              <NavArrowLeft width={15} height={15} strokeWidth={1.7} style={{ transform: 'rotate(90deg)' }} />
            </button>
            <button className="find-nav" onClick={() => doFind(true)} aria-label="下一个" title="下一个 (Enter)">
              <NavArrowRight width={15} height={15} strokeWidth={1.7} style={{ transform: 'rotate(90deg)' }} />
            </button>
            <button
              className="find-close"
              onClick={() => { setFindOpen(false); api.stopFindInPage(); }}
              aria-label="关闭查找"
            >
              <Xmark width={13} height={13} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      )}

      {/* ── 缩放 HUD ── */}
      {zoomHud != null && <div className="zoom-hud">{zoomHud}%</div>}

      {/* ── Toast ── */}
      {toast && <div className="toast">{toast}</div>}

      {/* ── 面板遮罩 ── */}
      {sheet !== 'none' && (
        <div className="sheet-overlay" onClick={() => setSheet('none')}>
          <div
            ref={sheetRef}
            className={`sheet ${sheet === 'bookmarks' ? 'sheet-bookmarks' : ''}`}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            {/* 设置面板 */}
            {sheet === 'settings' && (
              <>
                <div className="sheet-header">
                  <h2>设置</h2>
                  <button className="sheet-close" onClick={() => setSheet('none')} aria-label="关闭">
                    <Xmark width={15} height={15} strokeWidth={2} />
                  </button>
                </div>
                <div className="sheet-body">
                  <div className="setting-group">
                    <div className="setting-title">页面缩放</div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">缩放模式</div>
                        <div className="setting-desc">自适应铺满窗口宽度，或按 100% 原始大小显示</div>
                      </div>
                      <div className="segmented">
                        <button
                          className={settings.scaleMode === 'adaptive' ? 'seg active' : 'seg'}
                          onClick={() => patchSettings({ scaleMode: 'adaptive' })}
                        >
                          自适应
                        </button>
                        <button
                          className={settings.scaleMode === 'original' ? 'seg active' : 'seg'}
                          onClick={() => patchSettings({ scaleMode: 'original' })}
                        >
                          原始大小
                        </button>
                      </div>
                    </div>
                    {settings.scaleMode === 'adaptive' && (
                      <div className="setting-row">
                        <div>
                          <div className="setting-label">设计宽度</div>
                          <div className="setting-desc">页面按此宽度排版时恰好填满窗口（默认 1920）</div>
                        </div>
                        <div className="inline-field">
                          <input
                            type="number"
                            min={640}
                            max={3840}
                            step={10}
                            value={settings.designWidth}
                            onChange={(e) => setSettings((s) => ({ ...s, designWidth: Number(e.target.value) }))}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveDesignWidth(); }}
                          />
                          <span className="unit">px</span>
                          <button className="mini-btn primary" onClick={saveDesignWidth}>
                            {settingsSaved ? <Check width={13} height={13} /> : '应用'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="setting-group">
                    <div className="setting-title">搜索</div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">默认搜索引擎</div>
                        <div className="setting-desc">在地址栏输入非网址内容时使用</div>
                      </div>
                      <select
                        className="select"
                        value={settings.searchEngine}
                        onChange={(e) => patchSettings({ searchEngine: e.target.value })}
                      >
                        <option value="bing">Bing</option>
                        <option value="google">Google</option>
                        <option value="duckduckgo">DuckDuckGo</option>
                      </select>
                    </div>
                  </div>

                  <div className="setting-group">
                    <div className="setting-title">浏览</div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">单页模式</div>
                        <div className="setting-desc">新链接始终在当前窗口打开，不跳转系统浏览器</div>
                      </div>
                      <button
                        className={`switch ${settings.forceSinglePage ? 'on' : ''}`}
                        onClick={() => { api.toggleForceSinglePage(); }}
                        role="switch"
                        aria-checked={settings.forceSinglePage}
                        aria-label="单页模式"
                      >
                        <span className="switch-knob" />
                      </button>
                    </div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">窗口置顶</div>
                        <div className="setting-desc">始终显示在其他窗口之上</div>
                      </div>
                      <button
                        className={`switch ${settings.alwaysOnTop ? 'on' : ''}`}
                        onClick={() => api.toggleAlwaysOnTop()}
                        role="switch"
                        aria-checked={settings.alwaysOnTop}
                        aria-label="窗口置顶"
                      >
                        <span className="switch-knob" />
                      </button>
                    </div>
                  </div>

                  <div className="setting-group">
                    <div className="setting-title">快捷键</div>
                    <div className="setting-row">
                      <div>
                        <div className="setting-label">全局快捷键</div>
                        <div className="setting-desc">
                          隐藏窗口：{settings.hideShortcut} · 沉浸模式：{settings.immersiveShortcut}
                        </div>
                      </div>
                      <button className="mini-btn" onClick={() => { setSheet('none'); api.openShortcutDialog(); }}>
                        修改…
                      </button>
                    </div>
                  </div>

                  <div className="setting-group">
                    <div className="setting-title">快捷键参考</div>
                    <div className="shortcut-grid">
                      <span>地址栏</span><kbd>Ctrl</kbd><kbd>L</kbd>
                      <span>页内查找</span><kbd>Ctrl</kbd><kbd>F</kbd>
                      <span>缩放</span><kbd>Ctrl</kbd><kbd>+ / −</kbd>
                      <span>开发者工具</span><kbd>F12</kbd>
                      <span>隐藏 / 恢复</span><kbd>{settings.hideShortcut.replace('CommandOrControl', 'Ctrl')}</kbd>
                      <span>沉浸模式</span><kbd>{settings.immersiveShortcut.replace('CommandOrControl', 'Ctrl')}</kbd>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* 收藏夹面板 */}
            {sheet === 'bookmarks' && (
              <>
                <div className="sheet-header">
                  <h2>收藏夹</h2>
                  <button className="sheet-close" onClick={() => setSheet('none')} aria-label="关闭">
                    <Xmark width={15} height={15} strokeWidth={2} />
                  </button>
                </div>
                <div className="sheet-body">
                  <div className="bm-form">
                    <input
                      type="text"
                      placeholder="https://example.com"
                      value={bmUrl}
                      onChange={(e) => setBmUrl(e.target.value)}
                      aria-label="网址"
                    />
                    <input
                      type="text"
                      placeholder="别名"
                      value={bmAlias}
                      onChange={(e) => setBmAlias(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') submitBookmark(); }}
                      aria-label="别名"
                    />
                    <button className="mini-btn primary" onClick={submitBookmark}>
                      {editingBm != null ? '更新' : '添加'}
                    </button>
                  </div>
                  {bookmarks.length === 0 && <div className="panel-empty">暂无收藏</div>}
                  <div className="bm-list">
                    {bookmarks.map((b, i) => (
                      <div className="bm-row" key={i}>
                        <span className="bm-avatar">{(b.alias || '?').trim().charAt(0).toUpperCase()}</span>
                        <button className="bm-main" onClick={() => openBookmark(b)} title={b.url}>
                          <span className="bm-alias">{b.alias}</span>
                          <span className="bm-url">{b.url}</span>
                        </button>
                        <button
                          className="bm-icon-btn"
                          onClick={() => { setEditingBm(i); setBmUrl(b.url); setBmAlias(b.alias); }}
                          aria-label="编辑收藏"
                          title="编辑"
                        >
                          <EditPencil width={15} height={15} strokeWidth={1.7} />
                        </button>
                        <button
                          className="bm-icon-btn danger"
                          onClick={() => removeBookmark(i)}
                          aria-label="删除收藏"
                          title="删除"
                        >
                          <Trash width={15} height={15} strokeWidth={1.7} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* 关于面板 */}
            {sheet === 'about' && (
              <>
                <div className="sheet-header">
                  <h2>关于</h2>
                  <button className="sheet-close" onClick={() => setSheet('none')} aria-label="关闭">
                    <Xmark width={15} height={15} strokeWidth={2} />
                  </button>
                </div>
                <div className="sheet-body about-body">
                  <div className="about-logo">Adaptive Viewer</div>
                  <div className="about-version">版本 3.0.0</div>
                  <div className="about-desc">
                    基于 Electron 的自适应网页查看器，支持沉浸式浏览与智能缩放。
                  </div>
                  <div className="about-meta">作者：Walden Coder</div>
                  <div className="about-meta">图标：Iconoir（MIT License）</div>
                  <div className="about-disclaimer">
                    本软件为免费开源项目，仅供学习交流使用。严禁用于商业用途，使用本软件所产生的一切风险及法律责任由用户自行承担。
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
