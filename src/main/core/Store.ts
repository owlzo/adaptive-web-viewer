// src/main/core/Store.ts
import Store from 'electron-store';
import { logger } from './Logger';
import type { ScaleMode } from '../utils/zoom';
import type { SearchEngine } from '../utils/validators';

export interface Bookmark {
  url: string;
  alias: string;
}

export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

export interface StoreSchema {
  hideShortcut: string;
  immersiveShortcut: string;
  bookmarks: Bookmark[];
  /** 缩放模式：adaptive 自适应铺满 / original 原始大小 */
  scaleMode: ScaleMode;
  /** 自适应模式下的设计宽度 */
  designWidth: number;
  /** 搜索引擎 */
  searchEngine: SearchEngine;
  /** 按 origin 记忆的用户缩放倍率 */
  zoomByOrigin: Record<string, number>;
  /** 窗口位置与大小 */
  windowBounds: WindowBounds | null;
  /** 是否置顶 */
  alwaysOnTop: boolean;
  /** 单页模式（链接在当前窗口打开） */
  forceSinglePage: boolean;
}

const DEFAULTS: StoreSchema = {
  hideShortcut: 'CommandOrControl+H',
  immersiveShortcut: 'CommandOrControl+I',
  bookmarks: [],
  scaleMode: 'adaptive',
  designWidth: 1920,
  searchEngine: 'bing',
  zoomByOrigin: {},
  windowBounds: null,
  alwaysOnTop: false,
  forceSinglePage: true,
};

class StoreWrapper {
  private static instance: StoreWrapper;
  private store: Store<StoreSchema>;

  private constructor() {
    this.store = new Store<StoreSchema>({
      defaults: DEFAULTS,
      name: 'config'
    });
    logger.info('Store initialized successfully');
  }

  public static getInstance(): StoreWrapper {
    if (!StoreWrapper.instance) {
      StoreWrapper.instance = new StoreWrapper();
    }
    return StoreWrapper.instance;
  }

  public get<K extends keyof StoreSchema>(key: K): StoreSchema[K] {
    return this.store.get(key);
  }

  public set<K extends keyof StoreSchema>(key: K, value: StoreSchema[K]): void {
    this.store.set(key, value);
    logger.debug(`Store updated: ${key} = ${JSON.stringify(value)}`);
  }

  public getAll(): StoreSchema {
    return this.store.store;
  }
}

export const store = StoreWrapper.getInstance();
