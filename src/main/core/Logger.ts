import { app } from 'electron';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

export class Logger {
  private static instance: Logger;
  private level: LogLevel = LogLevel.INFO;

  private constructor() {
    if (!app.isPackaged) {
      this.level = LogLevel.DEBUG;
    }
  }

  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  private formatMsg(level: string, message: string, meta?: any): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level}] ${message} ${meta ? JSON.stringify(meta) : ''}`;
  }

  public info(message: string, meta?: any) {
    if (this.level <= LogLevel.INFO) console.info(this.formatMsg('INFO', message, meta));
  }

  public warn(message: string, meta?: any) {
    if (this.level <= LogLevel.WARN) console.warn(this.formatMsg('WARN', message, meta));
  }

  public error(message: string, error?: Error | unknown) {
    if (this.level <= LogLevel.ERROR) {
      const errorMsg = error instanceof Error ? error.stack : String(error);
      console.error(this.formatMsg('ERROR', message, errorMsg));
    }
  }

  public debug(message: string, meta?: any) {
    if (this.level <= LogLevel.DEBUG) console.debug(this.formatMsg('DEBUG', message, meta));
  }
}

export const logger = Logger.getInstance();