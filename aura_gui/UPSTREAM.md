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
| 旧预设temperature文本转数字/数组、非法值启动前拦截 | temperature桥接、实际worker路由/ASR参数准备、前端参数校验 | 上游提供同等类型规范化后转为调用上游 |

`adapter.py` 的 manifest 方法是唯一保留的完整读取实现，必须在上游修改 run_outcome 或 _read_run_summary 时对比；状态判定和退出码仍由上游决定。没有复制识别或翻译进程启动器。

## Windows 启动环境

桌面快捷方式仍以 `pythonw.exe -I -m aura_gui` 启动。`runtime.py` 在加载GUI/后端前，将入口交给同目录的 `python.exe`，使用 `CREATE_NEW_CONSOLE + STARTF_USESHOWWINDOW/SW_HIDE` 创建隐藏控制台。已经拥有控制台的 `python.exe` 不再重启。

在子进程加载GUI前，对隐藏控制台显式调用一次 `ShowWindow(SW_HIDE)`，消费Windows的“首次ShowWindow使用STARTUPINFO值”行为。否则pywebview首次显示主窗口时也会被隐藏，尽管shown/loaded事件已经触发。已有可见控制台不受影响。`tests/test_aura_native_startup.py` 使用真实WebView2同时检查页面loaded、主窗口原生可见性、控制台隐藏状态，纳入Actions发布门。

原因：`pythonw` 的 multiprocessing spawn worker 没有有效标准输出句柄，导入 `whisperjav.main` 执行 `fix_stdout()` 时会以 `OSError(9)` 退出，父进程只能看到 exit code 1 / no Drop-Box。单用 `CREATE_NO_WINDOW` 不能给后续worker和FFmpeg提供可继承的控制台。隐藏控制台使GUI、CLI、worker及普通外部工具共享有效控制台，同时保留上游的日志管道、取消与退出清理。此修复没有改变 `sys.executable` 或全局替换 `subprocess.Popen`。

`tests/test_aura_runtime.py` 用真正的 `pythonw → python → CLI → spawn worker` 轻量进程复现旧启动失败，验证新启动的隐藏状态、stdout/stderr、普通外部命令、取消进程树及隔离启动参数；不导入模型、不读取媒体。此测试已纳入Actions。完整ASR样本仍应单独串行验证。

## 更新检查

1. 工作区改动先形成可恢复的提交/备份，不能用 reset --hard 或全目录覆盖来同步。
2. 从日常分支创建一次性的上游更新分支，fetch upstream 后合并其默认分支。先处理6行翻译挂钩冲突。
3. 在项目完整 Python 环境运行 `python -m aura_gui.compatibility`。它检查调用签名、原 GUI 选项增删和所有管线 schema，不导入 ASR 模型。
4. 运行 `python tests/test_desktop_bridge.py`、GUI 相邻回归和前端交互。涉及模型执行变化时，再选短样本串行实跑。
5. 验证后执行 `scripts/build_aura_gui.ps1`；独立安装包命令见项目交接。确认原生窗口，再合回日常分支。是否提交/推送由维护者决定。

运行时不读取旧 HTML 和 i18n JS：`options.json` 与前端 `locale-zh.json` 是当前 UI 词汇快照。兼容门在更新时读取旧 HTML 用于发现菜单漂移；检测失败后应核对 CLI/schema 再更新快照，不能一键忽略。

调用链还依赖上游实例的进程/锁、run_summary、日志队列、关闭清理与平台辅助函数。兼容门不是任意未来版本保证，桥接专项与真实样本仍需保留。

温度兼容在 `config.prepare_pass` 完成：已启用且使用自定义参数的Whisper管线把 `"[0]"`、`"0"` 转为数字数组/数字，拒绝非数字、布尔值、空数组、负数及非有限数。禁用遍次、未启用的旧自定义参数和其他引擎不做这种转换。前端同时拒绝JSON合法但值类型错误的输入。验证通过AST执行真实 `apply_custom_params` 和 `_prepare_whisper_params` 方法体，避免导入模型；它覆盖的是参数调用链，不代表完整媒体推理验收。
