# 动效与图标选型

日期：2026-11-28。参考 [Vibe Design Tips 资源页](https://vibedesign.tips/zh/resources/) 与各库当前文档。

## 当前实现与建议

- 基础组件：HeroUI 3。
- 动画引擎：Motion 与 CSS。用于页面切换、选择指示、展开收起、进度和状态反馈。
- 图标已选定：**Kubai Icons 双色款**，`kubai-icons-react@0.17.0`，MIT 许可。
- 从 `kubai-icons-react/duotone/icons/*` 按图标导入，通过 `src/icons.tsx` 统一映射。导航、文件、操作和日志状态使用 Kubai 双色体系；下拉、勾选、关闭使用纯形状控件标记，由同一文件集中管理，避免与控件底色叠加。
- 颜色采用 `currentColor`，浅色调通过 `--kd-b` 与当前表面混合。普通信息图标保持静态，指定操作图标跟随父控件的悬停/焦点；页面动画开关和系统减少动态效果均覆盖图标动画。

## Aceternity UI 与 Magic UI

两者都是可选取的 React 动效组件资源，并不替代基础控件库和动画引擎。

| 资源 | 适合参考的组件 | 在本项目的用法 |
|---|---|---|
| [Magic UI](https://magicui.design/docs/components) | 数字变化、列表进入、局部淡入等 | 优先参考轻量状态动效。Animated List 的默认逐项延迟适合展示演示，日志必须即时出现，不能直接套默认行为 |
| [Aceternity UI](https://ui.aceternity.com/components) | 文件导入、展开卡片、状态按钮、菜单和浮层过渡 | 挑选与实际任务相关的交互细节。Multi Step Loader 默认按持续时间推进并循环，真实阶段须由后端事件控制 |

总体建议：Motion 负责整个应用的连续交互；按需要参考 Magic UI 或 Aceternity 的独立效果，复用 HeroUI 的焦点、键盘和浮层语义。保持日志内容即时可读。以上为选型建议，本轮未安装这两套组件。

## 图标资源比较

| 资源 | 已核对的能力 | 适配建议 |
|---|---|---|
| [Kubai Icons](https://icons.kubai.design/docs/) | React/Vue/静态 SVG；line、双色等样式；独立模块；交互动画和 reduced-motion 支持 | 已选用双色款，颜色和触发规则由项目统一控制 |
| [Remix Icon](https://remixicon.com) | 中性风格、line/fill 配套，包含丰富文件、音视频与系统图标 | 适合静态控件与高密度日志操作 |
| Lucide | 初版原型使用的线条图标 | 已从原型依赖中移除 |

资源页与 Kubai Icons 首页的图标数量不同，数量随版本变化，不以总数作为选型依据。实际引入时应检查所需图标清单和对应版本。
