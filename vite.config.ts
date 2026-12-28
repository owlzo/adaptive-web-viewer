// vite.config.ts
import { defineConfig } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron'
import react from '@vitejs/plugin-react'

const sharedVite = (outDir: string) => ({
  build: {
    outDir,
    // 多入口构建时不能内联动态导入
    rollupOptions: {
      external: ['electron', ...Object.keys(require('./package.json').dependencies || {})],
      output: {
        format: 'cjs' as const,
        entryFileNames: '[name].js',
        inlineDynamicImports: false,
      },
    },
  },
})

// 仅最后一个入口负责启动 Electron，避免开发模式下重复启动
const noStart = () => {}

export default defineConfig({
  // 🟢 1. 防止白屏的关键配置
  base: './',

  plugins: [
    react(),
    electron([
      {
        entry: 'src/main/main.ts',
        onstart: noStart,
        vite: sharedVite('dist-electron'),
      },
      {
        // 主窗口 preload
        entry: 'src/preload/index.ts',
        onstart: noStart,
        vite: sharedVite('dist-electron/preload'),
      },
      {
        // 网页视图 preload（最小权限）
        entry: 'src/preload/view.ts',
        onstart: noStart,
        vite: sharedVite('dist-electron/preload'),
      },
      {
        // 对话框 preload（快捷键 / 收藏）—— 最后一个入口负责启动 Electron
        entry: 'src/preload/dialog.ts',
        vite: sharedVite('dist-electron/preload'),
      },
    ]),
  ],
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
  },
})
