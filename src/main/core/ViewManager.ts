// src/main/core/ViewManager.ts
import { BrowserView, BrowserWindow, shell, WebContents } from 'electron';
import { logger } from './Logger';
import { debounce } from '../utils/validators';
import { layoutFixerScript } from '../scripts/layoutFixer';

const BASE_DESIGN_WIDTH = 1920;

export class ViewManager {
    private mainWindow: BrowserWindow;
    private view: BrowserView | null = null;

    // 状态记录
    private isExpanded: boolean = false;
    private isImmersive: boolean = false;
    private isForceSinglePage: boolean = true;

    constructor(window: BrowserWindow) {
        this.mainWindow = window;
        this.init();
    }

    public setForceSinglePage(enable: boolean) {
        this.isForceSinglePage = enable;
    }

    private init() {
        try {
            this.view = new BrowserView({
                webPreferences: {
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

            logger.info('ViewManager initialized successfully');
        } catch (error) {
            logger.error('Failed to initialize ViewManager', error);
            throw error;
        }
    }

    public loadURL(url: string) {
        if (!this.view) return;
        this.view.webContents.loadURL(url)
            .then(async () => {
                try { await this.view!.webContents.executeJavaScript(layoutFixerScript); } catch (e) {}
                this.applyLayoutLock();
            })
            .catch(err => logger.error(`Failed to load URL: ${url}`, err));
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
        const { width: winW, height: winH } = this.view.getBounds();
        if (winW <= 0 || winH <= 0) return;

        let scale = winW / BASE_DESIGN_WIDTH;
        scale = scale * 0.999;
        this.view.webContents.setZoomFactor(scale);

        const virtualHeight = winH / scale;
        const css = `
            html, body {
                width: ${BASE_DESIGN_WIDTH}px !important;
                min-width: ${BASE_DESIGN_WIDTH}px !important;
                max-width: ${BASE_DESIGN_WIDTH}px !important;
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
        try { await this.view.webContents.insertCSS(css); } catch (e) {}
    }

    public getWebContents(): WebContents | undefined {
        return this.view?.webContents;
    }
}