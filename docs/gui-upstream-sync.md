# 浮光 UI 与上游同步指南

日期：2026-11-28。当前工作分支 `main`。独立UI与工作流已提交、推送并完成首次自动发布；合并后的任务分支已清理。

## 仓库与结构

通过 GitHub fork 关系核实：

- origin：`https://github.com/LinYuanovo/WhisperJAV.git`
- upstream：`https://github.com/meizhong986/WhisperJAV.git`，默认分支 main；已登记本地 remote。
- 本轮基线：`78748ca0910e7869df3022b193001fc03fd9af37`。

```text
prototypes/gui/          React页面、设计变量、图标、前端词典
    ↓
aura_gui/api.py          React桥接与任务交互
    ↓
aura_gui/adapter.py      上游兼容与必要修复
    ↓
whisperjav/webview_gui/api.py → 原CLI/识别/翻译管线
```

`aura_gui/__main__.py` 独立启动，`settings.py` 存储独立设置，`assets/` 存放构建资源，`options.json` 是已支持菜单快照。原 GUI 和识别、翻译管线继续由上游维护。

原文件只有 `api.py` 增加6行翻译参数扩展点；`.gitignore` 另有两行本地脚本白名单。挂钩为原 GUI 默认原样返回参数，不改变其行为。其原因、修复清单与删除条件见 [UPSTREAM.md](../aura_gui/UPSTREAM.md)。

## 日常运行

```powershell
# 仓库根目录，使用完整后端环境
& 'C:\ProgramData\whisperjav\python.exe' -m aura_gui.compatibility
.\scripts\start_aura_gui.ps1 -Python 'C:\ProgramData\whisperjav\python.exe'
```

界面设置：Windows `%APPDATA%\whisperjav-aura\settings.json`，macOS `~/Library/Application Support/whisperjav-aura/settings.json`，Linux `~/.config/whisperjav-aura/settings.json`。

没有独立设置时只读导入旧 `gui_settings.json` 的值和 `aura_workspace`，不改写旧文件；首次保存写入独立设置。损坏配置会报告错误，不静默覆盖。翻译服务配置/密钥、引擎预设和 XXL 配置仍共享原 API 存储，确保执行与页面一致。

## 每次同步上游

以下是维护流程，不是本轮已执行的合并：

1. 查看 `git status`，先把当前工作形成经确认的提交或备份。不要用全目录覆盖同步工作区。
2. 从自己的日常分支创建更新分支，例如 `git switch -c sync/upstream-日期`，执行 `git fetch upstream` 和 `git merge upstream/main`。保留 fork 自己的功能提交。
3. 处理冲突，优先核对 `api.py` 翻译扩展挂钩。可用 `git apply --check aura_gui/upstream-translation-hook.patch` 检查缺少挂钩的源码；已经存在时不要重复应用。上游若有新的命令构建扩展点，调整 adapter 后删除旧挂钩。
4. 在完整环境执行 `python -m aura_gui.compatibility`。58个API签名、菜单差异和管线schema需通过；新增菜单项必须确认新UI对应入口，不能只修改快照消除提示。
5. 定向验证：`python tests/test_desktop_bridge.py`；原GUI相邻回归；`node --experimental-strip-types --test prototypes/gui/validation/desktop-options.test.mjs`；TypeScript与浏览器 `desktop-check.js`、`full-migration-check.js`。浏览器样本用 `make-desktop-fixture.py` 重新生成。
6. 若上游改了执行行为，用短样本串行验证受影响引擎和翻译，确认取消/成果状态。配置测试不加载ASR模型。
7. 验证后执行 `scripts/build_aura_gui.ps1`，生成UI wheel；完成审阅再合回日常分支。

Git没有冲突仅说明文本可合并；API返回结构、CLI语义、内部进程状态或模型默认值变化仍需回归。启动入口会检查所需API，缺失挂钩会直接报兼容错误。

## 独立 UI 包

完成回归后：

```powershell
.\scripts\build_aura_gui.ps1
& 'C:\ProgramData\whisperjav\python.exe' -m pip wheel ./aura_gui --no-deps --no-build-isolation -w ./aura_gui/dist
```

wheel 仅包含 `aura_gui` 和前端资源，不覆盖原 GUI；入口命令是 `whisperjav-aura`。在具备本 fork 后端及6行挂钩的环境中使用 `pip install --no-deps <wheel路径>`。本轮只构建、检查包内容，不安装到用户环境。

直接升级原作者pip包/覆盖原作者安装目录可能移除挂钩。推荐在fork源码中合并上游后，使用该fork后端环境；不能把这个UI wheel当作支持所有未修改上游版本的插件。

## 验证记录与边界

- 兼容门通过58个API签名、选项词汇和全部菜单管线schema。
- 桥接30项覆盖原设置只读迁移、独立写入、损坏设置保护、缺少API/菜单漂移、原GUI默认挂钩、拖放与finally清理，以及原有任务和成果检查。
- 原生WebView2调用独立包的catalog/schema/snapshot通过，界面控制台无错误或警告。测试窗口定时销毁期间pywebview有一次对象已释放的关闭竞态诊断；窗口正常退出，未运行任务。
- 真实模型/外部服务和独立wheel安装升级尚未实跑。本轮没有执行上游合并，无法据此承诺未来版本零维护。

最终构建：`aura_gui/dist/whisperjav_aura_ui-0.0.0-py3-none-any.whl`，336,200字节。包内容检查包含独立Python模块、options.json、index.html及JS/CSS，入口`whisperjav-aura`；不包含whisperjav后端模块。未执行安装。`--launcher` 原生验证通过实际入口启动/读取/退出，本次没有关闭竞态诊断。

## 自动跟随正式版本

已新增 `.github/workflows/aura-upstream.yml`：定时检查正式Release，临时合并后运行兼容/定向测试，构建配套后端与UI包，再普通推送并发布。冲突/失败保留诊断并通知；邮件及权限需一次性配置。工作流已在GitHub启用，首次运行与发布均成功；账号已开启Actions失败邮件。完整流程、Secrets和故障处理见 [Actions发布指南](gui-actions-release.md)。

日常用户安装更新包可直接双击「安装浮光.cmd」，自动发现安装并生成桌面快捷方式。有运行中的目标程序或处理任务时，确认后会帮你关闭并继续安装。命令行仍供开发和特殊环境使用；详见Actions发布指南。

### 2026-11-29 Windows后台任务启动修复

- 证据：所用Python 3.13安装中，`pythonw`启动的spawn worker执行上游 `fix_stdout()` 时复现句柄无效、exit code 1；换成隐藏控制台的 `python.exe` 后轻量worker退出0，stdout/stderr均可读。用户运行日志只有worker退出摘要，没有子进程异常堆栈。
- 实现：独立包 `aura_gui/runtime.py` 在GUI导入前完成入口重启，沿用上游所有处理启动器、日志管道和进程清理；桌面快捷方式无须更改。
- 验证：Windows真实轻量进程覆盖隐藏GUI/worker/外部命令、日志捕获、取消任务树及旧方式失败复现；桥接测试继续覆盖GUI关闭清理。Actions加入启动回归。本次未加载ASR模型、未重跑用户批次、未修改已安装环境。

后续主窗口可见性修正：实际pywebview的首个 `Show()` 也受到 `STARTUPINFO.wShowWindow=SW_HIDE` 影响，导致进程和WebView2存活但窗口不可见。普通WinForms窗口测试未覆盖此差异。`runtime.py` 现在在导入GUI前对隐藏控制台消费首次ShowWindow标记；真实WebView2复现显示旧代码loaded=true但visible=false，修复后loaded/visible均true且console_visible=false。新增独立原生启动测试加入Actions，以Windows实际可见性为准，不仅判断shown事件。

本机已安装环境同步了这一启动文件修复，旧文件保存在 `.github/aura/.tools/aura-window-backup-20261129/runtime.py`（本地忽略目录）。清理了三个确认无处理子任务的隐藏空闲实例，从安装入口参数重新启动后，Windows原生可见性检查及窗口截图均确认实际浮光页面显示，并显示“本地已连接”；没有运行媒体任务。

### 2026-11-29 专家参数temperature类型修复

- 证据：用户导出的错误列表中，同一输入出现125次 `Whisper transcription failed: '>' not supported between instances of 'str' and 'int'`。保存的工作区及两个旧预设中temperature为字符串 `"[0]"`。后端逐片段先用此参数识别，失败后使用最小参数重试，因此错误会重复，不等同于125个独立文件失败。
- 调用链：`prepare_pass → --passN-params JSON → apply_custom_params → params.provider.temperature → WhisperProASR._prepare_whisper_params → Whisper temperatures循环/t > 0`。原代码保留字符串，修复后变成 `[0]`，ASR准备为 `(0,)`。已有前端JSON解析只检查语法，未检查值类型；旧预设导入也缺少后端校验。
- 修复：浮光独立包转换合法旧文本温度、在启动前拒绝非法类型；参数编辑器拒绝字符串数组等无效JSON值。保留禁用遍次及其他引擎语义，不修改推理后端。
- 验证：真实参数路由及ASR方法体执行复现旧错误并确认修复，未导入ASR模型；浏览器实际编辑 `["0"]` 字符串数组时阻止应用，数字数组可应用并正确保存。当前完整磁盘日志为0字节，诊断依据为用户导出、保存配置、源代码及轻量复现；未将片段回退视为最终文件成功或失败。
- 本机同步：备份于 `.github/aura/.tools/aura-temperature-backup-20261129` 后更新已安装的 `config.py`、`api.py` 和编辑器资源，保留旧资源文件以兼容尚未关闭的窗口；未改写用户预设/设置。当前窗口重开后使用修复，未中断任务或重跑媒体。
