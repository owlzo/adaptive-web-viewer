import { app } from 'electron';
import fs from 'fs';
import path from 'path';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

const MAX_LOG_SIZE = 1024 * 1024; // 1 MB 轮转

export class Logger {
  private static instance: Logger;
  private level: LogLevel = LogLevel.INFO;
  private logFile: string | null = null;
  private writeFailed = false;

  private constructor() {
    if (!app.isPackaged) {
      this.level = LogLevel.DEBUG;
    }
    try {
      const dir = app.getPath('logs');
      fs.mkdirSync(dir, { recursive: true });
      this.logFile = path.join(dir, 'main.log');
      this.rotateIfNeeded();
    } catch (e) {
      // 日志文件初始化失败不应阻断应用启动，降级为仅控制台
      this.logFile = null;
    }
  }

  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  private rotateIfNeeded() {
    if (!this.logFile) return;
    try {
      if (fs.existsSync(this.logFile) && fs.statSync(this.logFile).size > MAX_LOG_SIZE) {
        const backup = this.logFile + '.1';
        if (fs.existsSync(backup)) fs.unlinkSync(backup);
        fs.renameSync(this.logFile, backup);
      }
    } catch (e) {
      // 轮转失败忽略，继续追加
    }
  }

  private formatMsg(level: string, message: string, meta?: any): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level}] ${message}${meta !== undefined ? ' ' + (typeof meta === 'string' ? meta : JSON.stringify(meta)) : ''}`;
  }

  private persist(line: string) {
    if (!this.logFile || this.writeFailed) return;
    try {
      fs.appendFileSync(this.logFile, line + '\n', 'utf8');
    } catch (e) {
      this.writeFailed = true;
    }
  }

  public info(message: string, meta?: any) {
    if (this.level <= LogLevel.INFO) {
      const line = this.formatMsg('INFO', message, meta);
      console.info(line);
      this.persist(line);
    }
  }

  public warn(message: string, meta?: any) {
    if (this.level <= LogLevel.WARN) {
      const line = this.formatMsg('WARN', message, meta);
      console.warn(line);
      this.persist(line);
    }
  }

  public error(message: string, error?: Error | unknown) {
    if (this.level <= LogLevel.ERROR) {
      const errorMsg = error instanceof Error ? error.stack : error !== undefined ? String(error) : undefined;
      const line = this.formatMsg('ERROR', message, errorMsg);
      console.error(line);
      this.persist(line);
    }
  }

  public debug(message: string, meta?: any) {
    if (this.level <= LogLevel.DEBUG) {
      const line = this.formatMsg('DEBUG', message, meta);
      console.debug(line);
      this.persist(line);
    }
  }
}

export const logger = Logger.getInstance();
