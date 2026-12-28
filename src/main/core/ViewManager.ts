// src/main/core/ViewManager.ts
import { BrowserWindow, WebContentsView, shell, WebContents, dialog, app } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './Logger';
import { debounce, isValidTargetUrl, getOrigin } from '../utils/validators';
import {
  computeEffectiveScale,
  computeBodyWidth,
  buildLayoutCSS,
  clampUserZoom,
  toZoomPercent,
  type ScaleMode,
} from '../utils/zoom';
import { layoutFixerScript } from '../scripts/layoutFixer';
import { homePageHTML } from '../scripts/homePage';
import { errorPageHTML } from '../scripts/errorPage';
import { store } from './Store';

/** 与主窗口共享的 preload 查找逻辑 */
function resolvePreload(name: string): string {
  let p = path.join(__dirname, 'preload', `${name}.js`);
  if (!fs.existsSync(p)) p = path.join(__dirname, 'preload', 'index.js');
  if (!fs.existsSync(p)) p = path.join(__dirname, `${name}.js`);
  return p;
}

// ── 注入脚本 ──────────────────────────────────────────────
// 这些脚本运行在沙箱化的网页上下文，只能访问 preload 暴露的最小 window.awv 能力

/** 布局容器 style 注入（后续直写 textContent，零 IPC） */
const styleBootstrapScript = `(function(){var s=document.getElementById('awv-layout');if(!s){s=document.createElement('style');s.id='awv-layout';document.head.appendChild(s);}})();`;

/** 沉浸模式中键拖拽窗口（仅沉浸模式启用） */
const immersiveDragScript = `
(function() {
  if (window.__awvDragInstalled) return;
  window.__awvDragInstalled = true;
  var dragging = false;
  document.addEventListener('mousedown', function(e) {
    if (e.button !== 1) return;
    e.preventDefault();
    dragging = true;
    window.awv && window.awv.dragStart && window.awv.dragStart(e.screenX, e.screenY);
  }, true);
  document.addEventListener('mousemove', function(e) {
    if (!dragging) return;
    window.awv && window.awv.dragMove && window.awv.dragMove(e.screenX, e.screenY);
  }, true);
  document.addEventListener('mouseup', function(e) {
    if (!dragging) return;
    dragging = false;
    window.awv && window.awv.dragEnd && window.awv.dragEnd();
  }, true);
  document.addEventListener('auxclick', function(e) { if (e.button === 1) e.preventDefault(); }, true);
})();
`;

/** 右键向左横滑后退（阈值 = 窗口宽 5%，随窗口尺寸动态计算） */
const rightSwipeScript = `
(function() {
  if (window.__awvSwipeInstalled) return;
  window.__awvSwipeInstalled = true;
  var swiping = false, startX = 0, startY = 0, moved = false;
  document.addEventListener('mousedown', function(e) {
    if (e.button !== 2) return;
    swiping = true; moved = false;
    startX = e.clientX; startY = e.clientY;
  }, true);
  document.addEventListener('mousemove', function(e) {
    if (!swiping) return;
    if (Math.abs(e.clientX - startX) > 3 || Math.abs(e.clientY - startY) > 3) moved = true;
  }, true);
  document.addEventListener('mouseup', function(e) {
    if (!swiping) return;
    swiping = false;
    if (!moved) return;
    var dx = e.clientX - startX;
    var threshold = Math.max(24, Math.round(window.innerWidth * 0.05));
    if (dx < -threshold && window.awv && window.awv.goBack) {
      e.preventDefault();
      e.stopPropagation();
      window.awv.goBack();
    }
    setTimeout(function () { moved = false; }, 0);
  }, true);
  document.addEventListener('contextmenu', function(e) {
    if (moved) { e.preventDefault(); e.stopPropagation(); }
  }, true);
})();
`;

export interface ViewState {
  isImmersive: boolean;
  isFindOpen?: boolean;
}

/** 顶部界面（工具栏 + 地址栏）高度；沉浸模式为 0 */
export const TOP_CHROME_HEIGHT = 96;
export const FIND_BAR_HEIGHT = 40;

export class ViewManager {
  private mainWindow: BrowserWindow;
  private view: WebContentsView;

  private isFindOpen = false;
  private isImmersive = false;
  private isForceSinglePage = true;

  /** 用户手动缩放倍率（1.0 = 无额外缩放） */
  private userZoomFactor = 1.0;
  private scaleMode: ScaleMode = 'adaptive';
  private designWidth = 1920;

  /** 当前加载的是否为主页 */
  private isHome = false;
  /** 当前地址是否为错误页 */
  private isErrorPage = false;
  /** 当前页面对应的 origin（用于按站记忆缩放） */
  private currentOrigin = '';
  /** 当前页面注入的布局样式 key */
  private layoutStyleKey: string | null = null;
  /** 当前是否已注入沉浸拖拽脚本 */
  private dragScriptInjected = false;
  /** 是否处于加载中 */
  private isLoading = false;
  /** 当前页面 favicon */
  private faviconUrl = '';

  /** 节流后的缩放+CSS 更新 */
  private scheduleZoomUpdate: () => void;

  constructor(window: BrowserWindow) {
    this.mainWindow = window;
    this.scaleMode = store.get('scaleMode') ?? 'adaptive';
    this.designWidth = store.get('designWidth') ?? 1920;
    this.isForceSinglePage = store.get('forceSinglePage') ?? true;
    this.scheduleZoomUpdate = this.makeThrottledUpdater();

    this.view = new WebContentsView({
      webPreferences: {
        preload: resolvePreload('view'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
        partition: 'persist:viewer',
      },
    });

    this.init();
  }

  private init() {
    try {
      const wc = this.view.webContents;

      wc.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      );

      // 窗口内 target=_blank：单页模式直接在当前视图加载，否则交给系统浏览器
      wc.setWindowOpenHandler(({ url }) => {
        if (!isValidTargetUrl(url)) return { action: 'deny' };
        if (this.isForceSinglePage) {
          this.loadURL(url);
        } else {
          shell.openExternal(url);
        }
        return { action: 'deny' };
      });

      // 仅允许 http/https 导航；其他协议（mailto/tel 等）交给系统处理
      wc.on('will-navigate', (event, url) => {
        if (!isValidTargetUrl(url)) {
          event.preventDefault();
          if (/^(mailto:|tel:|magnet:|thunder:|ed2k:)/i.test(url)) {
            shell.openExternal(url);
          }
        }
      });

      this.mainWindow.contentView.addChildView(this.view);

      // 初始布局
      this.updateBounds();

      this.mainWindow.on('resize', debounce(() => this.updateBounds(), 60));

      // ── 页面生命周期 ──
      wc.on('did-start-loading', () => {
        this.isLoading = true;
        this.emitState();
      });

      wc.on('did-stop-loading', () => {
        this.isLoading = false;
        this.emitState();
      });

      wc.on('did-finish-load', () => {
        this.isErrorPage = false;
        this.layoutStyleKey = null;
        this.injectBaseScripts();
        this.applyZoomAndCSS();
        this.emitState();
      });

      // 页面加载失败：显示本地错误页
      wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame) return;
        // ERR_ABORTED（-3）：快速导航/重定向中断，正常现象
        if (errorCode === -3) return;
        logger.warn(`did-fail-load: ${errorCode} ${errorDescription} ${validatedURL}`);
        this.lastFailedUrl = validatedURL;
        this.showErrorPage(validatedURL, errorCode, errorDescription);
      });

      // 渲染进程崩溃：尝试重载
      wc.on('render-process-gone', (_event, details) => {
        logger.error(`render-process-gone: ${details.reason} (exitCode=${details.exitCode})`);
        if (details.reason !== 'clean-exit') {
          this.showErrorPage(wc.getURL(), 0, `页面进程异常退出（${details.reason}）`);
        }
      });

      wc.on('unresponsive', () => {
        logger.warn('webContents unresponsive');
        this.emitState();
      });

      wc.on('responsive', () => {
        logger.info('webContents responsive again');
        this.emitState();
      });

      // 导航状态 → 推送渲染层
      wc.on('did-navigate', () => this.emitState());
      wc.on('did-navigate-in-page', () => this.emitState());

      wc.on('page-title-updated', () => this.emitState());
      wc.on('page-favicon-updated', (_event, favicons) => {
        this.faviconUrl = favicons?.[0] ?? '';
        this.emitState();
      });

      // 页面内查找结果
      wc.on('found-in-page', (_event, result) => {
        this.sendToRenderer('find-result', {
          activeMatchOrdinal: result.activeMatchOrdinal,
          matches: result.matches,
        });
      });

      // 用户手动缩放（Ctrl+滚轮 / 触摸板捏合）
      wc.on('zoom-changed', (event, zoomDirection) => {
        event.preventDefault();
        const step = zoomDirection === 'in' ? 1.1 : 1.0 / 1.1;
        this.setUserZoom(this.userZoomFactor * step);
      });

      // 下载
      wc.session.on('will-download', (_event, item) => {
        const filename = item.getFilename();
        const total = item.getTotalBytes();
        this.sendToRenderer('download-event', { type: 'started', data: { filename, total } });

        item.on('updated', (_e, state) => {
          this.sendToRenderer('download-event', {
            type: 'progress',
            data: {
              filename,
              state,
              received: item.getReceivedBytes(),
              total: item.getTotalBytes(),
            },
          });
        });

        item.on('done', (_e, state) => {
          const savePath = item.getSavePath();
          this.sendToRenderer('download-event', { type: 'done', data: { filename, state, savePath } });
          if (state === 'completed') {
            logger.info(`Download completed: ${filename} -> ${savePath}`);
          } else if (state === 'interrupted') {
            logger.warn(`Download interrupted: ${filename}`);
          }
        });
      });

      // 权限请求：默认全部拒绝（安全基线）
      wc.session.setPermissionRequestHandler((_wc, permission, callback) => {
        logger.warn(`Permission request denied: ${permission}`);
        callback(false);
      });

      // 页面内快捷键（焦点在网页视图内时生效）
      wc.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown') return;
        const ctrl = input.control || input.meta;
        const key = input.key.toLowerCase();

        if (ctrl && key === 'l') {
          event.preventDefault();
          this.mainWindow.webContents.focus();
          this.sendToRenderer('focus-address-bar');
        } else if (ctrl && key === 'f') {
          event.preventDefault();
          this.mainWindow.webContents.focus();
          this.sendToRenderer('toggle-find-bar');
        } else if (ctrl && key === 'r') {
          event.preventDefault();
          this.reload();
        } else if (key === 'f5') {
          event.preventDefault();
          this.reload();
        } else if (input.alt && key === 'arrowleft') {
          event.preventDefault();
          this.goBack();
        } else if (input.alt && key === 'arrowright') {
          event.preventDefault();
          this.goForward();
        } else if (ctrl && (key === '=' || key === '+')) {
          event.preventDefault();
          this.zoomIn();
        } else if (ctrl && key === '-') {
          event.preventDefault();
          this.zoomOut();
        } else if (ctrl && key === '0') {
          event.preventDefault();
          this.resetZoom();
        } else if (key === 'f12' && !ctrl && !input.alt) {
          event.preventDefault();
          wc.toggleDevTools();
        }
      });

      logger.info('ViewManager initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize ViewManager', error);
      throw error;
    }
  }

  // ── 注入脚本 ──────────────────────────────────────────────

  private injectBaseScripts() {
    const wc = this.view.webContents;
    wc.executeJavaScript(styleBootstrapScript).catch(() => {});
    wc.executeJavaScript(layoutFixerScript).catch(() => {});
    wc.executeJavaScript(rightSwipeScript).catch(() => {});
    if (this.isImmersive) {
      this.injectDragScript();
    }
  }

  private injectDragScript() {
    if (this.dragScriptInjected) return;
    this.dragScriptInjected = true;
    this.view.webContents.executeJavaScript(immersiveDragScript).catch(() => {});
  }

  // ── 缩放与布局 ──────────────────────────────────────────

  private makeThrottledUpdater(): () => void {
    let pending = false;
    return () => {
      if (pending) return;
      pending = true;
      setImmediate(() => {
        pending = false;
        this.applyZoomAndCSS();
      });
    };
  }

  private setUserZoom(next: number) {
    const clamped = clampUserZoom(next);
    if (Math.abs(clamped - this.userZoomFactor) < 0.0001) return;
    this.userZoomFactor = clamped;

    // 按 origin 记忆（主页不记忆）
    if (this.currentOrigin && !this.isHome) {
      const map = { ...store.get('zoomByOrigin') };
      map[this.currentOrigin] = clamped;
      store.set('zoomByOrigin', map);
    }

    this.applyZoomAndCSS();
    this.emitState();
  }

  /** 供外部（快捷键/按钮）调整缩放 */
  public zoomIn() {
    this.setUserZoom(this.userZoomFactor * 1.1);
  }

  public zoomOut() {
    this.setUserZoom(this.userZoomFactor / 1.1);
  }

  public resetZoom() {
    this.setUserZoom(1.0);
  }

  private applyZoomAndCSS() {
    const wc = this.view.webContents;
    if (wc.isDestroyed()) return;
    const { width: winW, height: winH } = this.view.getBounds();
    if (winW <= 0 || winH <= 0) return;

    const effectiveScale = computeEffectiveScale(
      winW,
      this.userZoomFactor,
      this.scaleMode,
      this.designWidth
    );

    wc.setZoomFactor(effectiveScale);

    if (this.scaleMode === 'adaptive') {
      const bodyWidth = computeBodyWidth(winW, effectiveScale);
      const css = buildLayoutCSS(bodyWidth);
      const styleKey = `bodyWidth:${bodyWidth}`;
      if (styleKey !== this.layoutStyleKey) {
        this.layoutStyleKey = styleKey;
        wc.executeJavaScript(
          `(function(){var s=document.getElementById('awv-layout');if(!s){s=document.createElement('style');s.id='awv-layout';if(document.head)document.head.appendChild(s);}if(s)s.textContent=${JSON.stringify(css)};})()`
        ).catch(() => {});
      }
    } else {
      // 原始大小模式：不锁 body 宽度，清空布局样式
      if (this.layoutStyleKey !== null) {
        this.layoutStyleKey = null;
        wc.executeJavaScript(
          `(function(){var s=document.getElementById('awv-layout');if(s)s.textContent='';})()`
        ).catch(() => {});
      }
    }

    this.sendToRenderer('zoom-changed', {
      percent: toZoomPercent(effectiveScale),
      userZoom: this.userZoomFactor,
    });
  }

  // ── 状态同步 ──────────────────────────────────────────────

  private sendToRenderer(channel: string, payload?: any) {
    if (this.mainWindow.isDestroyed()) return;
    this.mainWindow.webContents.send(channel, payload);
  }

  /** 汇总当前导航状态并推送给渲染层 */
  private emitState() {
    const wc = this.view.webContents;
    if (wc.isDestroyed()) return;

    let title = '';
    try {
      title = wc.getTitle() ?? '';
    } catch (e) { /* ignore */ }
    const favicon = this.faviconUrl;

    const url = wc.getURL() ?? '';
    const canGoBack = wc.canGoBack();
    const canGoForward = wc.canGoForward();

    const winW = this.view.getBounds().width;
    const effectiveScale = computeEffectiveScale(
      winW,
      this.userZoomFactor,
      this.scaleMode,
      this.designWidth
    );

    this.sendToRenderer('view-state', {
      url,
      title,
      favicon,
      canGoBack,
      canGoForward,
      isLoading: this.isLoading,
      isHome: this.isHome,
      isImmersive: this.isImmersive,
      zoomPercent: toZoomPercent(effectiveScale),
      userZoom: this.userZoomFactor,
      scaleMode: this.scaleMode,
    });
  }

  // ── 导航 ──────────────────────────────────────────────────

  public loadURL(url: string) {
    if (!isValidTargetUrl(url)) {
      logger.warn(`Rejected invalid URL: ${url}`);
      return;
    }
    this.isHome = false;
    this.isErrorPage = false;
    this.currentOrigin = getOrigin(url);

    // 按站点恢复缩放倍率
    const saved = store.get('zoomByOrigin')?.[this.currentOrigin];
    this.userZoomFactor = typeof saved === 'number' ? clampUserZoom(saved) : 1.0;
    this.layoutStyleKey = null;

    this.view.webContents.loadURL(url).catch((err) => {
      if (err && (err as any).code === 'ERR_ABORTED') return;
      logger.error(`Failed to load URL: ${url}`, err);
    });
  }

  /** 加载主页（内联 HTML） */
  public loadHomePage() {
    this.isHome = true;
    this.isErrorPage = false;
    this.currentOrigin = '';
    this.userZoomFactor = 1.0;
    this.layoutStyleKey = null;

    this.view.webContents
      .loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(homePageHTML))
      .catch(() => {});
  }

  /** 加载错误页 */
  private showErrorPage(url: string, code: number, description: string) {
    this.isErrorPage = true;
    const html = errorPageHTML({ url, code, description });
    this.view.webContents
      .loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
      .catch(() => {});
  }

  public reload() {
    if (this.isErrorPage) {
      // 错误页：重新加载上次失败的地址
      const last = this.lastFailedUrl;
      if (last) this.loadURL(last);
      else this.loadHomePage();
      return;
    }
    this.view.webContents.reload();
  }

  private lastFailedUrl = '';

  public goBack() {
    if (this.view.webContents.canGoBack()) this.view.webContents.goBack();
  }

  public goForward() {
    if (this.view.webContents.canGoForward()) this.view.webContents.goForward();
  }

  public stop() {
    this.view.webContents.stop();
  }

  public toggleDevTools() {
    this.view.webContents.toggleDevTools();
  }

  /** 打开主窗口内的覆盖层（设置/收藏面板/下载面板）时暂时隐藏网页视图，避免原生视图层遮挡 */
  public setOverlayOpen(open: boolean) {
    if (this.view.webContents.isDestroyed()) return;
    this.view.setVisible(!open);
  }

  // ── 页面内查找 ──────────────────────────────────────────

  public findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }) {
    if (!text) {
      this.view.webContents.stopFindInPage('clearSelection');
      return;
    }
    this.view.webContents.findInPage(text, options);
  }

  public stopFindInPage() {
    this.view.webContents.stopFindInPage('clearSelection');
  }

  // ── 视图状态 ──────────────────────────────────────────────

  public setViewStatus(status: ViewState) {
    const wasImmersive = this.isImmersive;
    this.isFindOpen = !!status.isFindOpen;
    this.isImmersive = status.isImmersive;

    if (status.isImmersive && !wasImmersive) {
      // 进入沉浸模式：注入拖拽脚本
      this.injectDragScript();
    } else if (!status.isImmersive && wasImmersive) {
      // 退出沉浸模式：重置标志，下次进入重新注入
      this.dragScriptInjected = false;
    }

    this.updateBounds();
    this.emitState();
  }

  public updateBounds() {
    if (this.mainWindow.isDestroyed()) return;
    const bounds = this.mainWindow.getBounds();

    let topBarHeight = TOP_CHROME_HEIGHT; // 工具栏(52) + 地址栏(44)
    if (this.isImmersive) {
      topBarHeight = 0;
    } else if (this.isFindOpen) {
      topBarHeight += FIND_BAR_HEIGHT;
    }

    this.view.setBounds({
      x: 0,
      y: topBarHeight,
      width: bounds.width,
      height: Math.max(0, bounds.height - topBarHeight),
    });

    this.scheduleZoomUpdate();
  }

  // ── 配置同步 ──────────────────────────────────────────────

  public setForceSinglePage(enable: boolean) {
    this.isForceSinglePage = enable;
    store.set('forceSinglePage', enable);
  }

  public setScaleMode(mode: ScaleMode) {
    this.scaleMode = mode;
    store.set('scaleMode', mode);
    this.layoutStyleKey = null;
    this.applyZoomAndCSS();
    this.emitState();
  }

  public setDesignWidth(width: number) {
    if (!Number.isFinite(width) || width < 640 || width > 3840) return;
    this.designWidth = Math.round(width);
    store.set('designWidth', this.designWidth);
    this.layoutStyleKey = null;
    this.applyZoomAndCSS();
    this.emitState();
  }

  // ── 只读访问 ──────────────────────────────────────────────

  public getWebContents(): WebContents {
    return this.view.webContents;
  }

  public getCurrentURL(): string {
    return this.view.webContents.getURL() ?? '';
  }

  public canGoBack(): boolean {
    return this.view.webContents.canGoBack();
  }
}
