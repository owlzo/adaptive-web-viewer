// src/main/core/ViewManager.ts

import { BrowserView, BrowserWindow, shell, WebContents } from 'electron';
import { logger } from './Logger';
import { debounce } from '../utils/validators';
import { layoutFixerScript } from '../scripts/layoutFixer';

const BASE_DESIGN_WIDTH = 1920;
// 🔴 删除了 SIDEBAR_WIDTH

export class ViewManager {
    private mainWindow: BrowserWindow;
    private view: BrowserView | null = null;
    private isExpanded: boolean = false;

    // 强制单页模式开关 (默认开启)
    private isForceSinglePage: boolean = true;

    constructor(window: BrowserWindow) {
        this.mainWindow = window;
        this.init();
    }

    public setForceSinglePage(enable: boolean) {
        this.isForceSinglePage = enable;
        logger.info(`Force Single Page Mode: ${enable}`);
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
                // 1. 强制单页模式 -> 内部加载
                if (this.isForceSinglePage) {
                    if (url.startsWith('http')) {
                        this.loadURL(url);
                    }
                    return { action: 'deny' };
                }
                // 2. 允许浏览器打开
                if (url.startsWith('http')) {
                    shell.openExternal(url);
                }
                return { action: 'deny' };
            });

            this.mainWindow.setBrowserView(this.view);

            this.setBounds(false);

            this.mainWindow.on('resize', debounce(() => {
                this.setBounds(this.isExpanded);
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

    // 🟢 核心修改：恢复全宽布局
    public setBounds(isExpanded: boolean) {
        if (!this.view) return;
        this.isExpanded = isExpanded;
        const bounds = this.mainWindow.getBounds();
        const topBarHeight = isExpanded ? 60 : 10;

        this.view.setBounds({
            x: 0,             // 🔴 左边距归零
            y: topBarHeight,
            width: bounds.width, // 🔴 宽度占满，不再减去 sidebar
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