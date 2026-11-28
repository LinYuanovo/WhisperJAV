# 上游依赖与更新边界

验证基线：`78748ca0910e7869df3022b193001fc03fd9af37`，项目1.10.3。

浮光源码、资源、适配和配置在本包中。React 源码在 `prototypes/gui`。本包可独立构建 wheel；安装时使用已有后端环境，不应顺带升级推理依赖。

## 必要的上游挂钩

`whisperjav/webview_gui/api.py` 仅保留6行增量：增加默认原样返回参数的 `_prepare_translation_command(args, options)`，在独立翻译创建子进程前调用它。原 GUI 行为不变。

保留此挂钩是因为原 `start_translation` 将参数拼接、启动锁、子进程与流读取写在同一个方法。完整复制该方法会漏掉上游生命周期修复，临时修改全局 Popen 又会影响并发调用。这个挂钩让 Aura 覆盖参数处理，其余仍由上游实现。上游若日后提供等效扩展点，再删除本地挂钩并调整适配器。

## 适配器承担的修复

| 兼容行为 | 回归证据 | 退出条件 |
|---|---|---|
| 显式场景 none、后置翻译 Ollama URL | real_builders / ensemble_translation | 上游构建器完整支持后删除补参 |
| 翻译零值、温度/Top P、临时 Ollama URL | translation_zero_limits | 上游参数构建器完整支持后删除覆盖 |
| 保存温度/Top P 零值恢复 | saved_translation_zero_values | 上游不再使用 or 默认值后删除覆盖 |
| manifest 整秒精度、旧文件签名、完整成果字段 | manifest / subprocess 两项 | 上游返回完整成果且时间判断正确后转为调用 super |

`adapter.py` 的 manifest 方法是唯一保留的完整读取实现，必须在上游修改 run_outcome 或 _read_run_summary 时对比；状态判定和退出码仍由上游决定。没有复制识别或翻译进程启动器。

## 更新检查

1. 工作区改动先形成可恢复的提交/备份，不能用 reset --hard 或全目录覆盖来同步。
2. 从日常分支创建一次性的上游更新分支，fetch upstream 后合并其默认分支。先处理6行翻译挂钩冲突。
3. 在项目完整 Python 环境运行 `python -m aura_gui.compatibility`。它检查调用签名、原 GUI 选项增删和所有管线 schema，不导入 ASR 模型。
4. 运行 `python tests/test_desktop_bridge.py`、GUI 相邻回归和前端交互。涉及模型执行变化时，再选短样本串行实跑。
5. 验证后执行 `scripts/build_aura_gui.ps1`；独立安装包命令见项目交接。确认原生窗口，再合回日常分支。是否提交/推送由维护者决定。

运行时不读取旧 HTML 和 i18n JS：`options.json` 与前端 `locale-zh.json` 是当前 UI 词汇快照。兼容门在更新时读取旧 HTML 用于发现菜单漂移；检测失败后应核对 CLI/schema 再更新快照，不能一键忽略。

调用链还依赖上游实例的进程/锁、run_summary、日志队列、关闭清理与平台辅助函数。兼容门不是任意未来版本保证，桥接专项与真实样本仍需保留。
