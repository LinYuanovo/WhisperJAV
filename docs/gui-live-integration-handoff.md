# 浮光 GUI 功能迁移交接

日期：2026-11-28。分支：`main`。UI提交 `f7482605` 已推送，首次自动发布提交 `22f58c28`。

## 当前状态

浮光采用 React 19、TypeScript、Vite、HeroUI 3、Motion 和 Kubai 双色图标，继续使用现有 pywebview/WebView2 容器与 Python 执行链。主要 GUI 功能已迁入真实 React 入口：文件队列、标准识别、完整集成参数、预设、独立/后置翻译、服务管理、日志、成果、偏好设置与帮助更新。各模块调用映射见 [功能覆盖清单](gui-api-coverage-inventory.md)。

已验证配置映射、任务生命周期、合成子进程输出、浏览器交互和实际 WebView2→Python 桥接。尚未进行各引擎真实媒体推理和外部翻译服务验收，不能将本次结果表述为所有模型端到端通过。

工作台只显示文件、配置和操作；运行日志是独立页签，位于工作台与字幕成果之间。界面使用白色底、灰色层次和小面积蓝色操作强调。

## 启动与构建

仓库根目录运行：

```powershell
# 首次准备前端依赖
npm --prefix prototypes/gui ci

# 回归完成后生成桌面资源
.\scripts\build_aura_gui.ps1

# 使用具备项目依赖的 Python 启动
.\scripts\start_aura_gui.ps1 -Python 'C:\ProgramData\whisperjav\python.exe'
```

浮光使用独立入口 `python -m aura_gui`，不再通过环境变量切换原启动器。普通 `whisperjav-gui` 仍进入原 GUI。构建资源位于 `aura_gui/assets/`，独立包清单在 `aura_gui/pyproject.toml`；原项目打包清单已恢复。此次交付包含源码、前端资源和独立 UI wheel，不包含引擎或安装器。

开发服务器：在 `prototypes/gui` 执行 `npm run dev`，地址 `http://127.0.0.1:5178`。`/?design=aura` 为合成演示；`/desktop.html` 是真实入口，需要 Python 桥接。浏览器回归只在隔离会话注入测试 API。

仓库说明里的 WJ 环境在本机未找到。本次轻量 Python 验证使用上述已安装运行时，未改动该安装的包和用户设置。`CLAUDE.md`、`memory/MEMORY.md` 在此检出中不存在，以现有 AGENTS 和源码为准。

## 代码与调用链

| 模块 | 责任与入口 |
|---|---|
| `prototypes/gui/src/DesktopApp.tsx`、`desktop.ts` | 队列、工作台、生命周期、日志、成果、设置恢复；页面字段映射 |
| `PassEditor.tsx`、`DesktopControls.tsx` | 各引擎参数、预设、组件/模型状态、XXL；共享表单控件 |
| `DesktopServices.tsx` | 翻译配置、服务连接、Ollama、更新/指南/环境检查 |
| `LogViewer.tsx`、`i18n.tsx`、`locale-en.json` | 搜索/筛选/跟随/详情/导出、中英文与可访问名称 |
| `aura_gui/api.py` | 继承原 API；catalog、workspace、schema、互斥、增量日志、成果/字幕读取、日志导出 |
| `aura_gui/config.py` | 组合真实参数 schema，补齐旧 collectConfig 的引擎标志，仅提交用户覆盖值 |
| `webview_gui/api.py` | 原 build_args / _build_twopass_args / start_translation、进程启动取消和输出读取 |
| `aura_gui/__main__.py` | 独立窗口、原生拖放、finally 关闭清理；复用原平台辅助函数 |
| `aura_gui/adapter.py` | 必要的上游参数/manifest兼容补丁 |
| `aura_gui/settings.py` | 独立配置，首次只读导入旧 GUI 配置 |
| `aura_gui/compatibility.py` | API签名、菜单选项和参数schema兼容检查 |

调用链：React 表单 → DesktopAPI → 原 API 参数构建器 → CLI → 原管线/翻译服务。参数编辑不会导入模型；测试禁止导入 torch、transformers、faster_whisper、crispasr 来“验证配置”。

## 迁移要点

- 标准模式覆盖现有菜单；Transformers 有独立参数入口。集成模式覆盖 Balanced/Fast/Faster/Fidelity、Transformers、Qwen/Anime/Cohere、各 CrispASR 管线及 XXL，支持关闭第二遍、融合策略和逐文件完成。
- 参数来自真实 schema：模型、灵敏度、VAD/分段、场景、增强/DSP、分帧、时间轴、对齐器及生成参数。HF 未覆盖默认值对齐实际 CLI/worker（batch=16，beam/temperature/stride 未指定）。外层流程/模型选择与参数包同步。
- 修改会重置自定义参数的流程/灵敏度/分段/场景需确认。参数支持搜索、分类、校验和恢复默认。预设保存/加载/覆盖/删除使用原 API；旧命名预设恢复失败会阻止相应集成任务使用默认值启动，重新加载或调整该遍后可继续。
- XXL 检查程序是否存在，复用原路径/额外参数设置；两遍同时使用 XXL 时要求相同程序与额外参数。
- 独立翻译支持原文/目标语言、服务/模型、端点、上下文、批量/重试/速率、流式、温度/Top P 和 Ollama URL。独立与集成翻译的服务/模型分别恢复和保存。处理配置独立保存在 `%APPDATA%/whisperjav-aura/settings.json`，可显式保存或开启“自动记住处理配置”后自动保存；上下文与公共翻译配置通过“保存翻译设置”写入，密钥需勾选“同时保存密钥”。
- 集成后翻译调用现有主 CLI：服务/模型、目标语言、语气、上下文、端点、流式、Ollama 地址随任务传入。批量/采样使用已保存翻译配置；主 CLI 没有独立翻译的重试/速率覆盖，集成表单不提供这些覆盖控件。
- 服务管理复用 Ollama 检测、启动、已安装/推荐列表、下载和连接测试。连接测试支持当前未保存端点/Ollama URL；服务管理操作使用已保存地址。旧 GUI 的更新入口已改为发布页面，新界面沿用此行为。
- 日志支持级别/文件/关键词筛选、详情、复制、原生导出和跟随。阅读位置跨页保留，停止跟随后显示新消息数量。后端未报告进度时显示等待上报。
- 原 manifest 的 done/empty/suspect/failed/skipped 语义保持一致；成果显示字幕数、覆盖率、翻译状态和备注，可预览实际字幕/译文及打开输出目录。

## 本轮修复的真实链路问题

1. `sceneDetector=none` 明确传入 CLI；输出格式与 Balanced VAD 版本保存后可恢复。
2. run_summary 原先裁掉 path、字幕数、覆盖率等字段，导致 React 成果缺少身份与信息；现在完整传递。
3. manifest 按整秒记录时间，与 GUI 小数秒起点比较会误判本次成果；现在容许该精度差，并在启动前记录旧文件签名，排除未变化的上次 manifest。
4. 独立翻译只收集本次变化的输出文件；旧译文不会算成本次生成。结果用“已生成”表达，不据此判断质量。
5. 翻译零重试/零速率/零温度可到达 CLI；读取保存设置时保留零值。集成后翻译携带当前 Ollama URL。
6. 复选框有绘线/缩放动效；下拉勾只在选中项显示；关闭/勾选/下拉用简单标记，语义图标使用 Kubai 双色。动效遵循系统减少动态效果。

## 验证证据

| 验证 | 结果与边界 |
|---|---|
| `tests/test_desktop_bridge.py` | 30 项通过；包含独立设置迁移、不覆盖原配置、兼容门与关闭/拖放；真实 schema/参数构建、互斥、保存恢复、遮蔽、旧输出排除、manifest 精度、导出、取消路由。多数替换 Popen，一项启动合成 Python 子进程验证流与两份成果；不做推理 |
| `validation/run-related-python.py` | 96 项通过：既有 run_summary、gui_settings、finish_each_file 回归；使用已有 pytest，临时目录隔离设置 |
| `validation/desktop-options.test.mjs` | 6 项：前端字段映射、桥接初始化、旧翻译模型优先级；TypeScript 检查通过 |
| `validation/desktop-check.js` | 三类任务、未知进度、启动失败、断连恢复、取消、成果预览/导出、设置与1440/900/600窗口 |
| `validation/full-migration-check.js` | 专用参数、非法数值、预设完整往返、缺失预设阻止误启动、旧翻译选择隔离、XXL、自动翻译、Ollama、服务检查、更新与中英文；含600px有内容参数弹窗 |
| `validation/native-bridge-smoke.py --interactive` | 实际 WebView2 调用 Python catalog、schema、snapshot 通过；本轮隔离原生运行记录三种调用，未启动任务 |
| 原型专项 | 勾选/下拉/独立日志页、原型交互/布局/Kubai 检查通过，见 `validation/REVIEW.md` |

浏览器使用 `playwright-cli`，合成目录/文件/响应不涉及用户媒体。截图在 `prototypes/gui/validation/screenshots/`；`native-aura-*.png` 为真实 WebView2，`desktop-live-*.png` 与 `parameters-*.png` 为合约测试。按先回归、后构建顺序交付；构建后仅检查资源清单与 diff。

## 后续真实环境验收

- 各实际安装引擎的小样本识别、双遍融合、真实翻译服务、模型下载/服务启动、GPU/CPU 回退、长任务取消和关闭窗口进程树清理尚待运行验证。
- 日志时间是接收时间，阶段来自已有进程输出；保留最近4,000条。没有引擎级完整结构化事件、实时重复合并、跨会话日志历史或虚拟列表。契约建议见 `gui-progress-integration.md`。
- 独立翻译 CLI 暂无逐文件结果 manifest，新页显示本次生成文件并保留任务失败状态；无法提供与识别 manifest 同等精度的逐文件质量结论。
- 中英文覆盖应用导航、表单、日志控件与状态；引擎参数说明、原始日志和错误按来源显示。
- 本轮桌面资源已重建：JS 815.45 kB / gzip 266.88 kB，CSS 528.86 kB / gzip 54.13 kB；原型生产资源也已重建。生产 bundle 仍有体积提示；独立 UI wheel 的安装升级尚未实测；默认原入口不变。继续实施前先看当前 diff，保留已提交的独立前端/桥接改动。

## 工作台宽栏调整

处理方案和输入文件已交换宽度：参数面板使用可伸展宽栏，文件队列为280–400px窄栏。专家模式在充足宽度下按三列显示流程/模型/灵敏度、场景/分段/增强；较窄面板使用双列或单列。参数设置置于每遍标题旁，预设与检查操作集中于工具行。基础模式、翻译、公共语言和高级选项分别使用成组双列布局，路径输入与选择按钮同排。

模式名称直接复用原 GUI 翻译键：Transcription Mode / Ensemble Mode / AI SRT Translate，对应“基础模式 / 专家模式 / AI 字幕翻译”；折叠区恢复“高级选项”。已验证三模式1440/900/600窗口、参数编辑与任务回归。最新界面截图：`prototypes/gui/validation/screenshots/workspace-wide-final.png`。

## 控件与动效补充

下拉文字已在触发框内垂直居中；输入/选择控件与旁侧按钮共享两行网格，标签行与控件行分开对齐。覆盖路径、预设、翻译连接与专家检查工具。普通检查/推荐操作统一次级按钮。处理方案切换增加共享滑动选中指示及内容过渡；沿用减少动态效果设置。详见 `prototypes/gui/validation/REVIEW.md` 的中心线量测和动画帧证据。


## 跟随上游维护（当前架构）

现已拆出独立 `aura_gui` 包，原 `webview_gui/main.py`、`assets/app.js`、`settings/gui_settings.py`、原 `pyproject.toml` 和原设置测试均恢复为当前 HEAD 版本。上游业务源码仅有 `api.py` 的6行翻译命令扩展挂钩；差异文件位于 `aura_gui/upstream-translation-hook.patch`。它让适配层补齐参数，而锁、启动、输出读取、取消仍复用上游。

菜单与翻译文本为本 UI 拥有的 JSON 快照，运行时不读取旧 HTML/JS。更新检查会检测菜单增删，避免上游新增选项悄悄遗漏。翻译配置、预设、XXL 设置仍通过原 API 共享，因为后端执行需要读取它们；浮光界面、语言和完整 workspace 独立保存。首次读取旧配置不修改原文件，首次保存后独立文件成为配置来源。

更新规程、已核实 upstream 地址、兼容边界和 wheel 命令见 [上游同步指南](gui-upstream-sync.md)；适配补丁退出条件见 [适配维护说明](../aura_gui/UPSTREAM.md)。
