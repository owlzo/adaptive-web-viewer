// src/main/core/AppIcon.ts
// 统一解析应用图标路径：开发环境（项目 resources/）与打包后（process.resourcesPath）
import { app } from 'electron';
import path from 'path';
import fs from 'fs';

const NAMES = ['icon.ico', 'icon.png'];

function buildCandidates(): string[] {
  const candidates: string[] = [];

  // 打包后：electron-builder extraResources 把图标复制到 resources/（即 process.resourcesPath）
  if (app.isPackaged) {
    for (const name of NAMES) {
      candidates.push(path.join(process.resourcesPath, name));
      candidates.push(path.join(process.resourcesPath, 'resources', name));
    }
  }

  // 开发环境 / 从项目根目录直接运行 dist-electron
  for (const name of NAMES) {
    candidates.push(path.join(__dirname, '../../resources', name));
    candidates.push(path.join(process.cwd(), 'resources', name));
  }

  return candidates;
}

/** 返回第一个存在的图标文件路径；都没有则返回 undefined */
export function resolveAppIconPath(): string | undefined {
  for (const p of buildCandidates()) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}
