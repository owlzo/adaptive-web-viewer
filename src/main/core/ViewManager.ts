// src/main/core/ViewManager.ts
import { BrowserView, BrowserWindow, shell, WebContents } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from './Logger';
import { debounce } from '../utils/validators';
import { layoutFixerScript } from '../scripts/layoutFixer';
import { homePageHTML } from '../scripts/homePage';

const BASE_DESIGN_WIDTH = 1920;

// 🆕 沉浸模式中键拖拽脚本
const immersiveDragScript = `
(function() {
  var dragging = false;
  var startX = 0, startY = 0;
  document.addEventListener('mousedown', function(e) {
    if (e.button !== 1) return; // 仅中键
    e.preventDefault();
    dragging = true;
    startX = e.screenX;
    startY = e.screenY;
    window.homeAPI && window.homeAPI.dragStart && window.homeAPI.dragStart(startX, startY);
  });
  document.addEventListener('mousemove', function(e) {
    if (!dragging) return;
    window.homeAPI && window.homeAPI.dragMove && window.homeAPI.dragMove(e.screenX, e.screenY);
  });
  document.addEventListener('mouseup', function(e) {
    if (!dragging) return;
    dragging = false;
    window.homeAPI && window.homeAPI.dragEnd && window.homeAPI.dragEnd();
  });
  // 防止中键点击默认行为（如自动滚动）
  document.addEventListener('auxclick', function(e) { if (e.button === 1) e.preventDefault(); });
})();
`;
// 🆕 右键横滑后退脚本（阈值 = window.innerWidth * 5%）
const rightSwipeScript = `
(function() {
  var swiping = false, startX = 0, startY = 0, moved = false;
  var threshold = Math.round(window.innerWidth * 0.05);
  document.addEventListener('mousedown', function(e) {
    if (e.button !== 2) return;
    swiping = true; moved = false;
    startX = e.clientX; startY = e.clientY;
  });
  document.addEventListener('mousemove', function(e) {
    if (!swiping) return;
    if (Math.abs(e.clientX - startX) > 3 || Math.abs(e.clientY - startY) > 3) moved = true;
  });
  document.addEventListener('mouseup', function(e) {
    if (!swiping) return;
    swiping = false;
    if (!moved) return; // 纯点击，让右键菜单正常弹出
    var dx = e.clientX - startX;
    if (dx < -threshold && window.homeAPI && window.homeAPI.goBack) {
      e.preventDefault();
      e.stopPropagation();
      window.homeAPI.goBack();
    }
  }, true);
  // 若发生滑动，阻止右键菜单
  document.addEventListener('contextmenu', function(e) {
    if (moved) { e.preventDefault(); e.stopPropagation(); }
  }, true);
})();
`;

export class ViewManager {
    private mainWindow: BrowserWindow;
    private view: BrowserView | null = null;

    // 状态记录
    private isExpanded: boolean = false;
    private isImmersive: boolean = false;
    private isForceSinglePage: boolean = true;

    // 🆕 用户手动缩放倍率（1.0 = 无额外缩放，由 Ctrl+滚轮 调节）
    private userZoomFactor: number = 1.0;
    // 🆕 上次注入 CSS 的 key，用于更新而非重复累积
    private lastCssKey: string | null = null;
    // 🆕 防止 applyLayoutLock 并发调用导致 CSS 丢失
    private isUpdatingCSS: boolean = false;

    constructor(window: BrowserWindow) {
        this.mainWindow = window;
        this.init();
    }

    public setForceSinglePage(enable: boolean) {
        this.isForceSinglePage = enable;
    }

    private init() {
        try {
            // 解析 preload 路径（与主窗口共用同一个 preload）
            let preloadPath = path.join(__dirname, 'preload/index.js');
            if (!fs.existsSync(preloadPath)) preloadPath = path.join(__dirname, 'index.js');

            this.view = new BrowserView({
                webPreferences: {
                    preload: preloadPath,
                    nodeIntegration: false,
                    contextIsolation: true,
                    sandbox: true,
                    backgroundThrottling: false,
                    scrollBounce: true,
                },
            });

            this.view.webContents.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36');

            this.view.webContents.setWindowOpenHandler((details) => {
                const { url } = details;
                if (this.isForceSinglePage) {
                    if (url.startsWith('http')) this.loadURL(url);
                    return { action: 'deny' };
                }
                if (url.startsWith('http')) shell.openExternal(url);
                return { action: 'deny' };
            });

            this.mainWindow.setBrowserView(this.view);

            // 初始布局
            this.updateBounds();

            this.mainWindow.on('resize', debounce(() => {
                this.updateBounds();
            }, 60));

            // 🆕 全局页面加载完成监听：注入脚本 + 应用布局（不受 loadURL 竞态影响）
            this.view.webContents.on('did-finish-load', () => {
                try { this.view!.webContents.executeJavaScript(layoutFixerScript); } catch (e) {}
                try { this.view!.webContents.executeJavaScript(immersiveDragScript); } catch (e) {}
                try { this.view!.webContents.executeJavaScript(rightSwipeScript); } catch (e) {}
                this.applyLayoutLock();
            });

            // 🆕 监听用户手动缩放（Ctrl+滚轮 / 触摸板捏合）
            this.view.webContents.on('zoom-changed', (event, zoomDirection) => {
                // 阻止 Chromium 默认缩放行为，由我们统一管理
                event.preventDefault();

                const step = zoomDirection === 'in' ? 1.1 : 1.0 / 1.1;
                this.userZoomFactor = Math.max(0.5, Math.min(3.0, this.userZoomFactor * step));

                logger.debug(`User manual zoom: ${zoomDirection}, userZoomFactor=${this.userZoomFactor.toFixed(2)}`);
                // 统一入口：缩放 + CSS 布局一起更新，确保页面始终填满窗口
                this.applyLayoutLock();
            });

            logger.info('ViewManager initialized successfully');
        } catch (error) {
            logger.error('Failed to initialize ViewManager', error);
            throw error;
        }
    }

    public loadURL(url: string) {
        if (!this.view) return;
        // 🆕 新页面加载时重置用户手动缩放和CSS key
        this.userZoomFactor = 1.0;
        this.lastCssKey = null;
        this.view.webContents.loadURL(url)
            .catch(err => {
                // ERR_ABORTED: 快速导航时前一个页面被中断，正常现象，静默忽略
                if (err && (err as any).code === 'ERR_ABORTED') return;
                logger.error(`Failed to load URL: ${url}`, err);
            });
    }

    /** 🆕 加载主页（内联 HTML，不走 React 渲染进程） */
    public loadHomePage() {
        if (!this.view) return;
        this.userZoomFactor = 1.46; // 🆕 主页默认缩放倍率
        this.lastCssKey = null;
        this.view.webContents.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(homePageHTML))
            .catch(() => {});
    }

    // 🟢 供外部调用：更新状态并重新布局
    public setViewStatus(status: { isExpanded: boolean; isImmersive: boolean }) {
        this.isExpanded = status.isExpanded;
        this.isImmersive = status.isImmersive;
        this.updateBounds();
    }

    public updateBounds() {
        if (!this.view) return;
        const bounds = this.mainWindow.getBounds();

        let topBarHeight = 32; // 默认标题栏高度

        if (this.isImmersive) {
            topBarHeight = 0; // 沉浸模式：完全无边框
        } else if (this.isExpanded) {
            topBarHeight = 80; // 展开模式：标题栏(32) + 搜索框(48)
        }

        this.view.setBounds({
            x: 0,
            y: topBarHeight,
            width: bounds.width,
            height: bounds.height - topBarHeight
        });

        this.applyLayoutLock();
    }

    private async applyLayoutLock() {
        if (!this.view) return;
        // 🔒 防止并发调用导致 CSS 丢失
        if (this.isUpdatingCSS) return;
        this.isUpdatingCSS = true;

        try {
        const { width: winW, height: winH } = this.view.getBounds();
        if (winW <= 0 || winH <= 0) return;

        // 组合缩放：自适应基础 × 用户手动倍率
        const baseScale = (winW / BASE_DESIGN_WIDTH) * 0.999;
        const effectiveScale = Math.max(0.25, Math.min(5.0, baseScale * this.userZoomFactor));

        this.view.webContents.setZoomFactor(effectiveScale);

        // body宽度动态适配：无论缩放级别如何，页面始终填满窗口
        //    bodyCSSWidth × effectiveScale = winW → bodyCSSWidth = winW / effectiveScale
        const bodyWidth = Math.round(winW / effectiveScale);
        const virtualHeight = Math.round(winH / effectiveScale);
        const css = `
            html, body {
                width: ${bodyWidth}px !important;
                min-width: ${bodyWidth}px !important;
                max-width: ${bodyWidth}px !important;
                height: ${virtualHeight}px !important;
                min-height: ${virtualHeight}px !important;
                overflow-x: hidden !important;
                overflow-y: auto !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            ::-webkit-scrollbar { display: none !important; }
            video, .xgplayer, .player-container, .bilibili-player-video-wrap {
                width: 100% !important;
                height: 100% !important;
                object-fit: contain !important;
                max-width: none !important;
                max-height: none !important;
            }
            .main-container, #root, #app { width: 100% !important; max-width: none !important; }
        `;
        // 先移除旧 CSS 再注入新 CSS，防止重复累积
        try {
            if (this.lastCssKey) {
                await this.view.webContents.removeInsertedCSS(this.lastCssKey);
            }
            this.lastCssKey = await this.view.webContents.insertCSS(css);
        } catch (e) {
            logger.error('Failed to update CSS', e);
        }
        } finally {
            this.isUpdatingCSS = false;
        }
    }

    public getWebContents(): WebContents | undefined {
        return this.view?.webContents;
    }

    /** 🆕 返回当前加载的 URL */
    public getCurrentURL(): string {
        return this.view?.webContents.getURL() ?? '';
    }

    /** 🆕 是否有上一页可后退 */
    public canGoBack(): boolean {
        return this.view?.webContents.canGoBack() ?? false;
    }

    /** 🆕 后退到上一页 */
    public goBack() {
        if (!this.view?.webContents.canGoBack()) return;
        this.view.webContents.goBack();
    }
}