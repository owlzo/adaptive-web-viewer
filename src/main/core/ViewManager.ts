// src/main/core/ViewManager.ts

import { BrowserView, BrowserWindow, WebContents } from 'electron';
import { logger } from './Logger';
import { debounce } from '../utils/validators';
import { layoutFixerScript } from '../scripts/layoutFixer';

// 设定基准宽度 (抖音/B站 PC版在这个宽度下布局最舒服)
const BASE_DESIGN_WIDTH = 1920;

export class ViewManager {
    private mainWindow: BrowserWindow;
    private view: BrowserView | null = null;
    private isExpanded: boolean = false;

    constructor(window: BrowserWindow) {
        this.mainWindow = window;
        this.init();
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

            this.mainWindow.setBrowserView(this.view);

            // 初始化：收起状态
            this.setBounds(false);

            // 监听窗口缩放
            this.mainWindow.on('resize', debounce(() => {
                this.setBounds(this.isExpanded);
            }, 60)); // 响应稍微快一点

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
                try {
                    // 1. 注入布局修复 JS (针对某些特定网站的广告或遮挡)
                    await this.view!.webContents.executeJavaScript(layoutFixerScript);
                } catch (e) {}

                // 2. 立即应用布局锁定
                this.applyLayoutLock();
            })
            .catch(err => {
                logger.error(`Failed to load URL: ${url}`, err);
            });
    }

    public setBounds(isExpanded: boolean) {
        if (!this.view) return;
        this.isExpanded = isExpanded;
        const bounds = this.mainWindow.getBounds();

        // 计算顶部留空高度
        const topBarHeight = isExpanded ? 60 : 10;

        // 设置物理尺寸
        this.view.setBounds({
            x: 0,
            y: topBarHeight,
            width: bounds.width,
            height: bounds.height - topBarHeight
        });

        // 重新计算并锁定布局
        this.applyLayoutLock();
    }

    /**
     * 🟢 核心修复：混合缩放算法
     * 1. 使用 setZoomFactor 做无损缩放 (解决边缘切割)
     * 2. 使用 insertCSS 强行撑大容器 (解决内容太小/留白)
     */
    private async applyLayoutLock() {
        if (!this.view) return;

        const { width: winW, height: winH } = this.view.getBounds();
        if (winW <= 0 || winH <= 0) return;

        // --- 第一步：原生缩放 (Native Zoom) ---
        // 计算当前窗口相对于 1920 的比例
        let scale = winW / BASE_DESIGN_WIDTH;

        // 关键技巧：稍微把比例调小 0.1%，留出极微小的安全边距
        // 这能彻底防止浏览器计算误差导致的滚动条闪烁或右边缘切割
        scale = scale * 0.999;

        // 应用原生缩放
        this.view.webContents.setZoomFactor(scale);


        // --- 第二步：CSS 布局锁定 (Layout Force) ---
        // 我们需要欺骗网页，让它以为自己始终在 1920px 宽度的屏幕上，
        // 并且强制把视频容器撑满，防止它因为有 max-width 而居中留白。

        // 反向计算虚拟高度：
        // 如果物理窗口高 500，缩放是 0.5，那网页感觉到的高度应该是 1000
        const virtualHeight = winH / scale;

        const css = `
            /* 1. 强制锁定根容器尺寸 */
            html, body {
                width: ${BASE_DESIGN_WIDTH}px !important;
                min-width: ${BASE_DESIGN_WIDTH}px !important;
                max-width: ${BASE_DESIGN_WIDTH}px !important;

                /* 高度也必须锁定，否则部分网页会无法滚动或留白 */
                height: ${virtualHeight}px !important;
                min-height: ${virtualHeight}px !important;

                overflow-x: hidden !important; /* 禁止横向滚动 */
                overflow-y: auto !important;   /* 允许纵向滚动 */
                margin: 0 !important;
                padding: 0 !important;
            }

            /* 2. 隐藏滚动条 (但保留滚动功能) */
            ::-webkit-scrollbar { display: none !important; }

            /* 3. 🟢 关键：强制视频容器充满 */
            /* 针对 抖音(xgplayer), B站(bilibili-player), 通用 video 标签 */
            video,
            .xgplayer,
            .player-container,
            .bilibili-player-video-wrap {
                width: 100% !important;
                height: 100% !important;
                object-fit: contain !important; /* 保持比例，或者用 cover 强制填满 */
                max-width: none !important;
                max-height: none !important;
            }

            /* 4. 修复某些侧边栏在缩放后错位的问题 */
            .main-container, #root, #app {
                width: 100% !important;
                max-width: none !important;
            }
        `;

        try {
            // 先清除旧的 CSS (如果有 key 的话，这里简单起见直接再次插入覆盖)
            await this.view.webContents.insertCSS(css);
        } catch (e) {
            // ignore
        }
    }

    public getWebContents(): WebContents | undefined {
        return this.view?.webContents;
    }
}