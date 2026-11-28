# WhisperJAV GUI 原型

React + TypeScript + Vite + HeroUI 3，使用 Motion、CSS 过渡和 Kubai 双色图标。当前选定浮光方案：白色背景与面板、浅灰层次、蓝色操作强调。三版入口保留用于对照，默认打开浮光。

## 运行

```powershell
cd E:\Programs\WhisperJAV\prototypes\gui
npm ci
npm run dev
```

- 晴昼：http://127.0.0.1:5178/?design=studio
- 夜航：http://127.0.0.1:5178/?design=midnight
- 浮光：http://127.0.0.1:5178/?design=aura

顶部切换方案，也可打开「比较方案」查看布局和动效差异。页面提供工作台、运行日志、字幕成果、偏好设置。

## 可体验功能

- 文件选择/拖入、示例素材添加、移除与清空。
- 转录、双遍融合、字幕翻译；模型、语言、灵敏度、详细参数和会话预设。
- 约 11 秒的模拟任务；暂停、继续、取消、进度、日志和完成状态。
- 切换原型和页面保留会话状态；任务运行中可从其他页面返回。
- 示例字幕预览和 SRT 下载。
- 动画开关、紧凑列表、开始任务时自动打开日志页（默认关闭）；遵循系统减少动态效果偏好。
- 任务监控：总体进度、当前文件、处理阶段、耗时、最近消息与逐文件状态。
- 结构化日志：级别/文件/关键词筛选、详情展开、重复次数、暂停跟随、新消息提示、复制和导出当前筛选结果。
- 演示场景：正常、警告恢复、失败、等待。失败保留已完成文件，等待状态的未知进度不显示百分比。

本原型未接入 Python 推理、真实翻译、输出目录选择和设置持久化。文件仅读取名称与大小，任务输出使用合成内容。参数用于体验配置交互，刷新页面重置会话。

## 三版设计

| 方案 | 布局 | 动效 |
|---|---|---|
| 晴昼 | 侧边导航，文件与配置双栏，底部运行区域 | 短距离淡入，轻快的状态切换 |
| 夜航 | 顶部导航，横向配置，文件列表与监控并列 | 水平过渡，较短切换时长 |
| 浮光 | 浮动导航，配置在左，文件在右 | 柔和弹簧与面板过渡 |

图标由 `src/icons.tsx` 统一管理，从 Kubai Icons 的 `duotone` 路径导入。动效和图标选型见 [选型记录](../../docs/gui-motion-icons.md)，正式进度与日志接入需求见 [接入分析](../../docs/gui-progress-integration.md)。

## 验证

`npm run build` 执行 TypeScript 检查与生产构建。

浏览器验收脚本位于 `validation/`，通过 `playwright-cli run-code --filename=...` 执行；依次覆盖任务流程、窗口尺寸和 kubai 专项交互。最终截图在 `validation/screenshots/`。检查记录见 `validation/REVIEW.md`。

## 浮光桌面接入

`desktop.html` / `src/DesktopApp.tsx` 是真实 pywebview 入口，与 `App.tsx` 的模拟原型分开。

仓库根目录运行：

```powershell
.\scripts\build_aura_gui.ps1
.\scripts\start_aura_gui.ps1 -Python 'C:\ProgramData\whisperjav\python.exe'
```

普通浏览器打开 `desktop.html` 没有 Python 桥接，会显示连接提示。原型预览仍使用 `/?design=aura`。

真实入口已接入专用引擎参数、完整预设、独立/后置翻译、Ollama 服务管理、更新/帮助、中英文、任务与成果。原 GUI 仍为普通启动方式的默认入口。功能覆盖和验证边界见 [真实接入交接](../../docs/gui-live-integration-handoff.md)。

浮光现由仓库根目录的 `aura_gui` 独立包启动，资源输出到 `aura_gui/assets/`。UI配置独立保存，首次只读导入旧配置；同步上游请先运行 `python -m aura_gui.compatibility`，详见 [上游同步指南](../../docs/gui-upstream-sync.md)。
