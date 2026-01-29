// vite.config.ts
import { defineConfig } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // 🟢 1. 防止白屏的关键配置
  base: './',

  plugins: [
    react(),
    electron({
      main: {
        entry: 'src/main/main.ts',
        vite: {
          build: {
            // 🟢 2. 修正这里：直接输出到 dist-electron 根目录
            // 这样生成的才是 dist-electron/main.js，匹配 package.json 的配置
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['electron', ...Object.keys(require('./package.json').dependencies || {})],
            },
          },
        },
      },
      preload: {
        input: 'src/preload/index.ts',
        vite: {
          build: {
            // 🟢 3. Preload 保持在子文件夹，配合 main.ts 的查找逻辑
            outDir: 'dist-electron/preload',
            rollupOptions: {
              external: ['electron', ...Object.keys(require('./package.json').dependencies || {})],
            },
          },
        },
      },
      renderer: {},
    }),
  ],
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
  },
})