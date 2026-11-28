# 初版预览验收

日期：2026-11-28。范围：三版 React/HeroUI 原型的实际浏览器渲染和交互。

## kubai-design-tips 检查

| 位置 | 检查结果与处理 | 参考 |
|---|---|---|
| 面板、输入、按钮 | 使用公共颜色、表面、圆角变量；嵌套按层级设置，胶囊按钮保留全圆；连续曲率采用特性检测增强 | [004 连续圆角](https://vibedesign.tips/004-continuous-corners/) |
| 模式和设置 | 模式用标签切换内容，模型用选择框；任务选项用复选框，即时偏好用开关；修正 HeroUI 3 的 Content 组合与可访问名称 | [020 选择控件](https://vibedesign.tips/020-choice-controls/) |
| 下拉、弹窗 | HeroUI 管理焦点、定位和 Escape；菜单沿触发锚点展开；进入/退出采用各自缓动 | [009 浮层](https://vibedesign.tips/009-overlays/)、[锚点](https://x.com/Kubai087/status/2123076115464098210) |
| 页面、面板与任务状态 | 三版有不同过渡节奏，统一使用 Motion/CSS；快速切换、展开收起可继续响应；系统减少动态效果与页面开关已验证 | [011 缓动](https://vibedesign.tips/011-easing-curves/)、[015 连续性](https://vibedesign.tips/015-ui-continuity/) |
| 文件与结果空状态 | 保留页面结构，提供添加示例或返回工作台入口；空队列禁用开始操作 | [022 空状态](https://vibedesign.tips/022-empty-states/) |
| 任务与错误反馈 | 进度、暂停、取消和结果可见；其他页面保留任务入口；文件类型错误留在导入弹窗内，成功操作用简短提示 | [017 加载状态](https://vibedesign.tips/017-loading-states/)、[016 通知](https://vibedesign.tips/016-toast-or-notification/) |
| 图标按钮提示 | 使用 HeroUI Tooltip 触发器，约 500ms 悬停延迟、100ms 关闭延迟；按钮可键盘访问并有可访问名称 | [025 悬停时间](https://vibedesign.tips/025-hover-timing/) |
| 密度和可读性 | 文案以功能、操作和必要状态为主；统一 SVG 图标；提高浅色辅助文字对比；三版窄窗波形与任务文本的重叠已修正 | [设计系统检查](https://x.com/Kubai087/status/2123266417671958600) |

## 已执行检查

- `interaction-check.js`：添加/移除样例、模型选择、滑块/复选框、预设保存、暂停/继续、切换设计保留进度、完成结果、预览/SRT 下载、翻译、取消、双遍、偏好设置、弹窗关闭和空队列。
- `visual-check.js`：三版分别在 1440×1000、900×800、600×900 检查；面板不超出窗口，波形不与任务文字重叠；桌面尺寸开始按钮可见；下拉键盘选择；系统减少动态效果；无非预期浏览器错误或警告。
- `kubai-check.js`：悬停提示、非法文件的持久错误提示、文件输入、离开工作台后的任务入口、快速切换设计/展开详细参数、鼠标操作开关。
- 人工查看三版桌面截图与窄窗截图。工具以 `playwright-cli` 操作实际浏览器，未运行 Python 推理。

减少动态效果检查会触发 Motion 开发环境的提示性警告，验收只排除此条已知提示。构建目前存在前端 chunk 大小提示；原型阶段保留，正式选型后按页面与组件拆分。

## 边界

这是选型用交互原型，未完成现有 WhisperJAV 全部能力的迁移。真实模型任务、原生 pywebview、屏幕阅读器完整流程和生产安装升级不在本次验证范围内。

## 浮光细化验收

- 浮光采用白色背景和面板，浅灰层次，蓝色操作与进度强调。截图：`screenshots/aura.png`；初版对照：`screenshots/aura-before-white.png`。
- 统一采用 `kubai-icons-react@0.17.0` 双色图标，按单个图标导入。已有 Lucide 依赖已移除；下拉、勾选和关闭使用共享纯形状标记。普通图标静态，指定操作图标响应父控件的悬停/焦点，并遵循动画设置。
- 新任务监控显示总体进度、当前文件与阶段、已用时间、最近消息、逐文件结果。日志提高字号和行高，使用级别图标与文字、文件/阶段上下文和展开详情。
- `task-monitor-check.js` 已验证警告恢复、重复次数展示、关键词与文件筛选、跟随开关、新消息计数、向上滚动暂停跟随、日志导出、失败保留已完成字幕、等待状态的未知进度、取消与 900/600px 布局。
- 更新后重新验证了原有交互与三版响应布局。Kubai 规则重点复核 017 进度反馈、016 持久问题提示、020 筛选控件、025 图标提示和设计变量一致性。

当前阶段事件与重复次数来自合成样本，正式后端上报与实时合并需求见仓库 `docs/gui-progress-integration.md`。Magic UI/Aceternity 为选型参考，本轮动效实现继续使用 Motion。

## 控件与独立日志页复查

- 主导航顺序：工作台 → 运行日志 → 字幕成果 → 偏好设置。工作台保留文件、配置和操作；日志页展示当前文件/阶段、进度、完成数、耗时、最近消息及持久问题提示。
- 日志按时间、级别、文件/阶段、消息分列；表头固定。级别筛选显示数量，警告/错误以图标、文字与浅色背景共同提示；窄窗口使用字段标签。搜索、详情、跟随状态和阅读位置跨页保留。导出包含文件名和阶段。
- 控件统一：40×24 胶囊开关与18×18圆形滑块；复选框单层底色；下拉、关闭、勾选使用纯形状标记。导航、文件和语义操作继续使用 Kubai 双色。
- 浮光颜色计算：正文 12.95:1、辅助文字 6.19:1、文件状态 5.35:1、蓝色操作 5.39:1、危险状态 5.29:1、警告状态 5.53:1、选中项 6.40:1。以上为指定文字/表面变量的 WCAG 对比度计算，不代表全应用无障碍认证。
- `controls-log-page-check.js`：导航顺序、控件标记、键盘勾选、开关实际位移、自动打开日志页、跨页阅读/搜索/详情恢复、三版 1440/900/600px 日志布局均通过。
- `task-monitor-check.js`、`interaction-check.js`、`visual-check.js`、`kubai-check.js` 相关回归通过。修正了下拉可访问名称重复、窄窗口浮动导航固定高度、日志概况排序与窗口缩放后的跟随位置。
- 依据 kubai 020 核查选择控件语义与选中状态、015 核查切页状态连续性、017 核查真实/未知进度表达。人工查看工作台、日志、设置、弹窗及窄窗截图；最终预览检查未发现浏览器错误或警告。TypeScript 与生产构建通过，仍有原型 chunk 大小提示。
- 最终截图：`screenshots/aura-controls-after.png`、`screenshots/aura-logs-final.png`、`screenshots/aura-switches-after.png`、`screenshots/aura-close-after.png`。此前截图保留用于对照。

## 工作台精简与首批真实接入

当前版本工作台只保留文件、配置和操作；监控与日志集中在运行日志页。共享控件修复了未选中项也显示勾的问题，并加入复选框绘线、缩放和淡入动效，遵循减少动态效果。

`ui-fixes-check.js` 验证三主题选中标记、工作台无重复监控、键盘勾选；原型任务/日志/布局/kubai 与阅读状态脚本已按新布局调整后通过。实际截图：`aura-workspace-final.png`、`aura-dropdown-fixed.png`。

真实前端 `DesktopApp.tsx` 与 pywebview API 对接。浏览器合约验收 `desktop-check.js` 和真实 WebView2 连接验证通过；后端13项、前端映射5项专项通过。真实媒体推理未运行，完整迁移状态见 `docs/gui-live-integration-handoff.md`。`desktop-live-*.png` 是合约测试截图，`native-classic-handoff.png` 是真实 WebView2 交接截图。


## 完整功能接入复核（第二轮）

- 实际前端新增全部引擎参数分类、搜索、校验、预设管理、XXL 路径、模型/组件状态、服务与更新。工作台与独立日志页边界保持一致。
- `full-migration-check.js` 覆盖完整配置流程、600px有内容参数弹窗、旧预设恢复失败拦截、自动记住配置启停、独立/集成翻译模型隔离、Ollama/连接/更新及语言切换。
- Python 桥接25项、既有 GUI 定向96项、前端映射6项通过；`desktop-check.js` 验证三类任务、异常、成果、导出和1440/900/600布局。
- 真实 WebView2 读取 catalog、schema、snapshot 通过；截图 `native-aura-parameters.png`、`native-aura-settings.png`。合成合约截图：`parameters-populated-600.png`、`parameters-transformers.png`、`parameters-anime-whisper.png`、`parameters-moss-crispasr.png`、`desktop-live-*.png`。
- 按 Kubai 020 核查值选择与单一勾标，009 核查弹窗/焦点/窄窗，017 核查未知进度与等待反馈。共享动画、颜色和圆角体系沿用浮光方案；查看实际截图后未发现溢出或遮挡操作。
- 浏览器未发现非预期错误/警告。模型推理、外部翻译、下载服务与安装包未在此轮实跑；完整边界见 `docs/gui-live-integration-handoff.md`。

最终截图复查发现并修复了桌面通用输入样式覆盖日志搜索图标留白的问题；`desktop-live-logs-final.png` 展示修复结果。最终浏览器控制台0错误、0警告。桌面与原型生产资源均已重建，构建成功，保留 chunk 体积提示。

## 工作台宽栏与旧版命名

- 处理方案宽栏、输入文件窄栏；专家参数按容器宽度三/双/单列排列，参数操作与预设工具行归组。翻译与高级选项采用双列，窄窗单列。
- 对照原 `assets/index.html` 与 `i18n_zh.js` 恢复“基础模式 / 专家模式 / AI 字幕翻译 / 高级选项”。
- 浏览器逐项验证三模式在1440/900/600的面板和表单边界；600px竖向排列。查看专家1440/900、翻译1440的截图，布局和控件均未溢出。
- `full-migration-check.js` 与 `desktop-check.js` 已更新模式名称并回归。TypeScript 通过；控制台0错误、0警告。截图 `workspace-wide-final.png` 和 `workspace-wide-{mode}-{width}.png` 使用合成文件。

## 控件对齐与模式切换复核

- 共享 Select.Trigger 显式垂直居中；单行/换行值使用一致行高，修正触发框加高后文字偏上的问题。
- 新增共享 control-action-row 两行网格：标签独占第一行，控件及操作按钮位于第二行并居中。覆盖输出目录、XXL路径、预设加载/检查、预设保存/删除、翻译密钥/连接；修正 TextField 实际类名 textfield，使样式生效。
- 检查组件、检查模型状态、推荐模型、使用指南和删除预设统一使用次级按钮。表单网格、参数弹窗与服务操作行使用垂直居中；窄窗口工具行自动换行。
- 基础/专家/AI字幕翻译切换使用 Motion 共享选中底板和内容淡入/位移过渡，遵循现有动画开关及启动时的系统减少动态效果。
- 浏览器量测下拉值、输出目录与预设操作中心线偏差小于1px；选中底板横坐标采样353.42→132.55→109，确认运动轨迹。三模式1440/900/600边界检查、快速切换、减少动态效果启动均通过。减少动态效果测试产生一条 Motion 开发提示，属于预期提示。
- 截图：`controls-aligned-workspace.png`、`controls-aligned-preset.png`、`controls-translation-{width}.png`、`mode-switch-midpoint.png`。交互继续使用隔离合成数据。

最终补充：XXL路径和翻译连接行的中心线量测通过；`full-migration-check.js`、`ui-fixes-check.js` 回归通过。普通模式控制台0错误/0警告，强制减少动态效果时只有 Motion 已知提示。


## 上游隔离验收

真实入口已迁入 `aura_gui`。30项桥接、96项原GUI回归、6项前端映射通过；58个API约定、菜单词汇和schema检查通过。重新生成样本后的完整交互和任务回归通过；独立原生包的catalog/schema/snapshot调用通过，实际启动器 `native-bridge-smoke.py --launcher` 启动和退出通过。

原界面、设置模块、打包清单已恢复原样；业务源码仅保留6行翻译扩展点，原GUI行为有回归保护。独立设置迁移/防覆盖、接口漂移、拖放和关闭清理均有专项覆盖。桌面资源及独立UI wheel已构建；包内容静态检查完成，未安装。
