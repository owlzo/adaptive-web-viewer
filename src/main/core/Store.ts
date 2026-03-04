// src/main/core/Store.ts
import Store from 'electron-store';
import { logger } from './Logger';

interface StoreSchema {
  hideShortcut: string; // 全局隐藏快捷键，例如 'CommandOrControl+H'
}

const DEFAULTS: StoreSchema = {
  hideShortcut: 'CommandOrControl+H' // 默认 Ctrl+H / Cmd+H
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
    logger.debug(`Store updated: ${key} = ${value}`);
  }

  public getAll(): StoreSchema {
    return this.store.store;
  }
}

export const store = StoreWrapper.getInstance();
