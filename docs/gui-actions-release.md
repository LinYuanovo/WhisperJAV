# GitHub Actions：跟随上游 Release 并发布浮光更新包

工作流：`.github/workflows/aura-upstream.yml`，名称 **Aura upstream release**。

## 已实现的流程

每天北京时间09:23检查上游正式Release，也支持手动运行。GitHub定时调度可能延迟。默认只跟随发布版本，不追踪上游main的每次提交。

1. 查询 `meizhong986/WhisperJAV` 最新非草稿、非预发布Release，获取标签实际指向的提交。
2. 在GitHub临时检出中将该提交合入fork的默认分支；冲突立即中止，在运行摘要列出文件。不会自动选ours/theirs，也不会强推。
3. 保留fork自己的 `.github/workflows/` 和 `.github/aura/`。上游CI调整由维护者单独审核，避免自动同步改变自己的发布和通知策略；这些目录发生文本冲突仍会停止。
4. Windows runner运行58个API约定、菜单/schema兼容门、34项桥接测试、4项Windows进程回归、1项真实WebView2启动可见性检查、92项GUI回归、7项前端映射/参数校验和TypeScript检查。4项依赖完整PyTorch的CLI检查明确排除；不下载模型、不做GPU推理。
5. 构建新版前端，以及相同源码的**后端wheel + Aura UI wheel**。更新zip还包含安装脚本、构建信息；另提供源码zip和SHA256清单。
6. 只读构建job完成后，单独的发布job取得写权限，验证提交关系与包摘要。若默认分支在构建期间被人更新，拒绝覆盖，需重跑。
7. 普通快进推送fork默认分支，创建草稿Release，上传全部文件后公开。所有包都完整上传才公开Release。
8. 任一步失败，workflow呈失败状态；邮件通知见下文。构建失败时main不变；发布失败可能发生在main已更新之后，此时保留草稿/运行产物，不能把它当作未合并。

已公开版本再次检查会跳过。发布中途失败不会被当作成功：只有记录对应公开Release才跳过；再次完整运行会生成新的运行编号标签。可以直接重跑失败的发布job（前提是main仍等于候选提交且产物未过期）。手动勾选rebuild可重建同一上游版本。

标签采用 `aura-r<上游release-id>-<上游SHA>-run<运行id>-<尝试次数>`。UI源码版本保持原值，zip/Release/构建清单标识对应的上游和fork提交。

## 一次性上线配置

已于2026-11-28上线：浮光UI与工作流提交 `f7482605` 已合入并推送main；工作流状态为active。首次运行 [46158968572](https://github.com/LinYuanovo/WhisperJAV/actions/runs/46158968572) 的build、publish均成功，发布提交为 `22f58c28`。下列步骤保留供新fork或权限变化时使用。

1. 审阅并提交当前GUI与自动化改动，合入并推送fork默认分支main。定时任务只从默认分支运行。
2. 打开fork的Actions页，启用Actions（fork初次可能需要手动启用），确认允许工作流使用GitHub官方actions。
3. 发布job请求 `contents: write`。如果仓库或组织限制写权限，需在Settings → Actions → General允许相应权限。分支保护/Ruleset必须允许该维护方式；工作流不会绕过保护。
4. 通常不需要额外PAT。若保护规则要求指定身份，可将仅授权该fork、具有Contents读写权限的token保存为 `AURA_SYNC_TOKEN`。它只在发布步骤使用。同步保留fork当前CI策略，但合并历史可能引入修改过workflow的上游提交；如果GitHub因此拒绝推送，还需要该fork的Workflows写权限（classic PAT对应workflow scope）。第一次推送这些workflow文件所用token同样需具备workflow修改权限。
5. 按下一节配置邮件，然后从Actions手动运行一次 **Aura upstream release**，确认真实云端构建和通知路径。

本机令牌读取Actions管理权限API仍返回403，但源码推送、工作流触发、运行查询均成功；首次云端发布使用默认GITHUB_TOKEN成功，不需要额外AURA_SYNC_TOKEN。没有新增SMTP Secrets。

## 失败邮件：二选一

### A. GitHub原生通知（不需要SMTP）

打开 [GitHub通知设置](https://github.com/settings/notifications)，在Actions通知中启用Email并勾选 **Only notify for failed workflows**。收件地址使用GitHub账号已验证的通知邮箱。

已在LinYuanovo账号的通知页面核实当前状态为 **Email · Failed workflows only**，无需再次开启；未进行人为失败/邮件收件测试。这是账号设置，yml不能指定任意收件人。定时任务通知与最后修改cron的用户相关；首次上线应确认通知归属自己的账号。若希望固定收件人，使用下面的SMTP方式。

### B. 工作流直接发送SMTP邮件

在fork → Settings → Secrets and variables → Actions添加以下Repository secrets：

| Secret | 内容 |
|---|---|
| `AURA_SMTP_HOST` | SMTP服务器主机名 |
| `AURA_SMTP_PORT` | 465（默认，TLS）或587（STARTTLS） |
| `AURA_SMTP_USER` | SMTP登录账号 |
| `AURA_SMTP_PASSWORD` | 邮箱授权码/应用密码 |
| `AURA_MAIL_FROM` | 发件地址 |
| `AURA_MAIL_TO` | 收件地址 |

密码不要写入仓库或聊天。完全不配置SMTP时，通知job会提示使用GitHub原生通知；配置了一部分会明确失败，不会声称邮件已发送。SMTP发送使用证书校验与TLS，邮件只包含仓库、失败job和Actions运行链接，不附源码、字幕或日志内容。实际收件取决于邮箱服务，当前仅用模拟SMTP验证，未发送测试邮件。

邮件提醒涵盖合并冲突、接口不兼容、测试/构建失败和发布权限/分支竞态；并非每封失败邮件都意味着Git冲突。收到后先打开运行链接查看首个失败步骤。

## 下载和安装

已经安装上游程序的Windows用户只需：

1. 下载对应版本的 `*-update.zip` 并全部解压。
2. 双击 **安装浮光.cmd**；如有程序或任务正在运行，点击“是”让安装器帮你关闭并继续。
3. 完成后双击桌面的 **WhisperJAV 浮光**。

安装入口会查找注册表、常见安装目录和已激活环境。有一个有效安装时自动使用；有多个时显示选择列表，未找到时打开目录选择器。安装前校验两个wheel及Python/上游版本。发现运行中的目标程序时，列出进程名与PID并询问是否关闭；确认后先请求窗口退出，5秒后结束仍存活的程序及其子任务，检查退出后才安装。处理中的任务会中断；选择“否”取消本次安装。版本不匹配时先安装对应上游版本。安装期间离线使用包内wheel，不重新下载模型或推理依赖。

关闭范围为所选安装中的 WhisperJAV、浮光和它们的子任务（包括推理worker、翻译、FFmpeg及WebView子进程）。其他安装和无关Python程序不在关闭范围内。安装器核对进程创建时间，避免误关复用PID的进程；无法读取进程信息、权限不足或任务仍未退出时停止安装并提示处理方式。

桌面快捷方式直接指向安装环境，所以解压目录可以在安装完成后移走。以后更新仍是解压后双击安装入口。若安装位置需要管理员权限，右键该入口选择“以管理员身份运行”。原GUI入口保留。

浮光启动时会自动使用同一环境的 `python.exe` 和隐藏控制台，供处理任务、multiprocessing worker及外部命令继承。修复了从 `pythonw.exe` 直接运行任务引起的黑框闪现和worker标准输出句柄无效；更新后从桌面快捷方式重新打开浮光生效。

特殊位置仍可指定解释器：`install.ps1 -Python <python.exe完整路径>`。首次安装仍需先有完整的上游环境；本更新包不含GPU运行库、FFmpeg或模型。

## 故障与维护

- 合并冲突：在本地更新分支手工解决，验证后推送，再重跑。
- 兼容门失败：核对API/菜单/schema变更，适配后重跑；不要为了通过检查直接删校验。
- 发布失败：查看main是否已推进和是否有草稿；可重跑失败job，或手动重新运行。旧公开版本不会被替换。
- main被其他提交更新：新运行会以新main重新构建，绝不强推回旧候选。
- 公共仓库60天没有活动时，GitHub可能自动停用schedule；无更新时本工作流不会制造空提交保活。被停用时需要在Actions重新启用。
- GITHUB_TOKEN推送不会递归触发普通push工作流，因此所有必要检查在本次发布流水线内执行；使用PAT时可能触发现有push工作流。
- 云端运行耗时/Actions配额、SMTP可达性、分支保护仍取决于GitHub和账号配置。

## 本地验证

`actionlint`校验通过。隔离环境中自动化专项9项、58个兼容约定、桥接30项、GUI92项通过。自动化专项使用临时Git仓库覆盖无冲突合并、冲突回退、已有公开版本跳过、草稿重试、CI策略保留、推送竞态、模拟TLS邮件和构建bundle/更新包。测试未向真实GitHub仓库推送、未创建真实Release、未发送邮件。

参考：[Actions邮件通知](https://docs.github.com/en/subscriptions-and-notifications/how-tos/managing-github-actions-notifications)、[定时任务及60天停用规则](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)。

实际打包补充：使用当前源码和隔离CI依赖在临时Git仓库执行真实双wheel打包，更新zip约6.05MB、源码zip约33.43MB，构建成功。临时副本已清理，原工作分支未提交；该验证不等同于GitHub runner上的首次运行。


## 已发布版本

[Aura · v1.10.3](https://github.com/LinYuanovo/WhisperJAV/releases/tag/aura-r460106342-78748ca091-run46158968572-1) 已公开，包含6,053,059字节的更新zip、源码zip和SHA256SUMS。首次云端没有实际冲突，冲突中止与分支竞态由专项模拟仓库验证。


双击安装补充：Windows PowerShell 5.1专项验证了自动选择、路径含空格/特殊字符、版本不匹配和损坏包拒绝写入、安装/检查/快捷方式顺序。所有安装和快捷方式写入边界均使用模拟，不修改测试机器的安装；本机只读发现了一个有效的1.10.3安装。

自动关闭补充：Windows PowerShell 5.1专项覆盖确认/取消、窗口正常退出、强制清理退出期间产生的子任务、权限失败、超时、进程查询失败、多安装及嵌套Conda环境隔离、无关Python/FFmpeg排除及PID复用。关闭、安装和桌面写入均用模拟边界；只读使用测试进程本身验证OS句柄与创建时间核对，未停止用户进程。
