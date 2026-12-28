# Adaptive Web Viewer

> **v3.0.0** — 基于 Electron 的自适应网页查看器，macOS HIG 风格界面，沉浸式浏览与智能缩放。

## 功能特性

- 🌐 **网页浏览** — 独立窗口中加载和浏览任意网页
- 🔍 **地址栏搜索** — 输入网址直达，输入关键词走搜索引擎（Bing / Google / DuckDuckGo 可选）
- 📱 **自适应缩放** — 三种缩放模式：自适应铺满（默认）、原始大小；支持自定义设计宽度；按站点记忆缩放倍率
- 🖱️ **手动缩放** — `Ctrl+滚轮` 或工具栏按钮自由调节，缩放时显示 HUD，`Ctrl+0` 复位
- 🏠 **起始主页** — 搜索框 + 收藏夹，内联渲染（不经过 React 进程）
- ⭐ **收藏夹** — 面板内直接添加 / 编辑 / 删除，数据持久化
- 📑 **页内查找** — `Ctrl+F` 打开查找栏，显示匹配计数，Enter / Shift+Enter 切换
- ⬇️ **下载管理** — 下载面板显示进度，支持在文件夹中显示
- 🧭 **完整导航** — 后退 / 前进 / 刷新 / 停止；`Alt+←/→` 快捷键；右键向左横滑后退
- 📌 **窗口置顶** — 一键将窗口固定在最前
- 🔗 **单页模式** — 强制所有链接在当前窗口打开，不跳转系统浏览器
- 🎮 **沉浸模式** — 隐藏全部 UI，中键拖拽移动窗口，全局快捷键切换
- ⌨️ **老板键** — 自定义全局快捷键，**一键隐藏/恢复**窗口（Toggle 模式）
- 📋 **系统托盘** — 最小化到托盘，右键菜单快捷操作
- 🌗 **深色模式** — 跟随系统外观自动切换（macOS 语义色）

## 技术栈

| 层 | 技术 | 版本 |
|---|---|---|
| 桌面框架 | Electron | 45.x（WebContentsView） |
| 运行时 | Node.js | 18+ |
| 前端 | React + TypeScript | 18.x / 5.x |
| 构建 | Vite | 5.x |
| 存储 | electron-store | 8.x |
| 图标 | Iconoir (`iconoir-react`) | 7.x（MIT） |
| 测试 | Vitest | 2.x |

## 快速开始

```bash
# 安装依赖
npm install

# 开发模式运行（热更新）
npm run dev

# 类型检查
npm run typecheck

# 单元测试
npm test

# 构建 Windows 安装包
npm run build
```

## 快捷键

| 快捷键 | 作用域 | 功能 |
|---|---|---|
| `Ctrl+L` | 窗口内 | 聚焦地址栏 |
| `Ctrl+F` | 窗口内 | 打开 / 关闭页内查找 |
| `Ctrl+R` / `F5` | 窗口内 | 重新加载 |
| `Alt+←` / `Alt+→` | 窗口内 | 后退 / 前进 |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 窗口内 | 放大 / 缩小 / 复位 |
| `F12` | 窗口内 | 开发者工具 |
| `Ctrl+滚轮` | 网页内 | 放大 / 缩小（按站点记忆） |
| `Ctrl+H`（可自定义） | 全局 | **隐藏 / 恢复**窗口（Toggle 老板键） |
| `Ctrl+I`（可自定义） | 全局 | 切换沉浸模式 |

> 全局快捷键仅在窗口外生效时也可用；窗口内快捷键不占用系统全局。

## 配置

### 自定义快捷键

1. 点击工具栏 **设置** → **修改…**，或直接打开快捷键设置对话框
2. 点击「捕获」后按下组合键（需要至少一个修饰键，或 F1–F12）
3. 点击 **保存** 生效

### 支持的快捷键格式

```
CommandOrControl+H        # Win: Ctrl+H  /  Mac: Cmd+H
CommandOrControl+Shift+H
Alt+Shift+H
Ctrl+Alt+H
```

### 缩放模式

- **自适应**（默认）：页面按「设计宽度」（默认 1920px）排版时恰好铺满窗口宽度，不出现水平滚动条；窗口缩放时自动重算
- **原始大小**：按 100% 显示，仅应用用户手动缩放
- 用户缩放倍率按站点 origin 记忆，换页自动恢复

## 安全基线

- 三套独立 preload：主窗口 / 网页视图 / 对话框，权限最小化
- 所有 IPC 校验 sender 来源；收藏夹等敏感接口仅对本地内联页面（`data:` 协议）开放
- 外部网页无法调用拖拽、快捷键、设置等任何主进程能力
- 仅允许 http/https 导航；`file://` 等协议一律拒绝
- 权限请求默认全部拒绝（摄像头 / 麦克风 / 定位 / 通知）
- 对话框与网页视图启用 `sandbox: true`
- 单实例锁防止多开抢占全局快捷键

## 界面设计

界面视觉规范来自真实调研（非自由发挥）：

- **Apple Human Interface Guidelines**（developer.apple.com/design/human-interface-guidelines）
  - Color：系统语义色 light/dark 色值（systemBlue `#007aff` / `#0a84ff`，label `#1d1d1f` / `#f5f5f7`，secondaryLabel `#6e6e73` / `#a1a1a6`）
  - Typography：macOS 文本样式（标题 16 semibold，Body 13，Footnote 12，Caption 11）
  - Toolbars：工具栏 52px、无边框图标按钮、最多三组
  - Windows：交通灯按钮 12px 圆点、8px 间距
  - Materials / Dark Mode：半透明面板、语义色自动适配
  - Layout：8pt 网格间距
- **Iconoir**（iconoir.com，MIT License，v7.12.2，1671 个图标，24px 网格 / 1.5px 描边）
- **应用图标**（原创）：`resources/icon.svg` 矢量源文件，蓝色 macOS 圆角底盘 + 白色浏览器窗口卡片（含交通灯）+ 取景框与对角双箭头（自适应缩放）；由 `npm run icon` 一键生成 1024px `icon.png` 与多尺寸 `icon.ico`（256/128/64/48/40/32/24/20/16，用于打包、窗口、任务栏与托盘）

## 版本历史

### v3.0.0
- ✅ **安全重构**：preload 权限隔离、IPC sender 校验、权限默认拒绝、单实例锁、sandbox
- ✅ **macOS HIG 界面**：交通灯窗口控制、52px 工具栏、地址栏、查找栏、设置/收藏/关于面板、深色模式
- ✅ **Iconoir 图标库**：替换全部 emoji 图标
- ✅ **原创应用图标**：SVG 源文件 + `npm run icon` 生成多尺寸 ICO，用于 exe、窗口、任务栏与托盘
- ✅ **导航状态机**：标题/图标/URL 实时同步，前进/刷新/停止，错误页与崩溃恢复
- ✅ **缩放重写**：三种模式、按站记忆、HUD、可见滚动条、设计宽度可配
- ✅ **浏览器能力**：页内查找、下载面板、`target=_blank` 处理、`mailto:` 等外链
- ✅ **资源占用**：Electron 45 + WebContentsView、backgroundThrottling、独立会话分区、移除未用依赖
- ✅ **工程质量**：Vitest 单元测试 23 项、文件日志轮转、窗口状态持久化
- ✅ **滚轮修复**：移除 `body` 的 `overflow-x:hidden`（仅保留 `html` 层），修复 B 站等页面加载后鼠标滚轮失效的问题

### v2.1.0
- 手动缩放、Toggle 老板键、自适应重构、CSS 去重

### v1.2.0
- 全局隐藏快捷键、自定义快捷键设置、electron-store 持久化

### v1.0.0
- 初始版本发布

## 作者

**Walden Coder**

## 许可证

MIT
