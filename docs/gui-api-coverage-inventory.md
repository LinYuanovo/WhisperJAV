# GUI 功能与调用覆盖清单

日期：2026-11-28。对照 `assets/app.js` 的事件、配置收集、API 和消费端核验。“已接入”表示 React 功能与 Python 调用已连通。实跑范围见 [交接文档](gui-live-integration-handoff.md)。

| 旧界面能力 / API | 新界面入口 | 消费链与状态 |
|---|---|---|
| select_files / select_folder / select_srt_files / select_srt_folder / select_output_directory | 文件队列、输出设置 | 已接入；inspect_desktop_paths 校验，原生拖放同链 |
| get_default_output_dir / get_gui_settings / get_version / get_ui_language | get_desktop_catalog | 已接入默认配置、语言和版本 |
| start_process / build_args | 标准识别、Transformers 编辑器 | 已接入；实际 CLI 参数构建与高级设置回归 |
| start_ensemble_twopass / _build_twopass_args | PassEditor、融合、后置翻译 | 已接入；双遍标志、模型、none 场景、内置 VAD、专用参数包 |
| get_pipeline_defaults / get_transformers_schema / get_qwen_schema / get_crispasr_customize_defaults | get_desktop_pass_schema → 参数弹窗 | 已接入全部菜单管线；真实默认与自定义覆盖分离 |
| get_segmenter_schema / get_scene_detector_schema / get_component_schema | aura_gui.config → 分类参数 | 已接入；搜索、校验、重置与外层选择同步 |
| get_speech_segmenter_backends / get_speech_enhancer_backends | 检查组件 | 已接入；不可用项禁选并显示安装提示 |
| get_enhancer_schema | 人声增强/DSP/仅增强 VAD 输入 | 迁移实际执行的增强选择；旧弹窗 device/model 独立对象未进入 collectConfig/CLI，不把死字段当作生效能力 |
| get_crispasr_status / get_chronosjav_crispasr_status | 检查模型状态 | 已接入；关联对齐/时间模型选择，只读模型状态 |
| get_byop_preferences / select_xxl_exe / save_byop_preferences | XXL 参数与程序选择 | 已接入；程序校验、额外参数、双遍一致性 |
| list_presets / load_preset / save_preset / delete_preset | 预设选择、参数弹窗 | 已接入；覆盖/删除确认、完整往返、旧 schema 迁移、恢复失败阻止误启动 |
| save_gui_settings / set_ui_language | 偏好设置 | 已接入；手动保存/自动记住开关、语言即时切换；独立 Aura settings.json 保存完整 pass/HF/动效配置 |
| get_translation_providers / get_translation_settings / get_translation_tab_state | 翻译及服务与模型 | 已接入；独立/集成服务模型分别恢复、自定义模型优先 |
| save_translation_settings / save_translation_tab_state | 保存翻译设置 / 保存设置 | 已接入；上下文明确保存、密钥单独勾选、零值保持 |
| test_provider_connection | test_desktop_provider → 检查连接 | 已接入；当前自定义端点/Ollama URL 可测试，其他服务复用原方法 |
| detect_ollama / start_ollama_server / list_ollama_models | 服务与模型 | 已接入；解析实际对象列表，管理读取已保存地址 |
| get_ollama_curated_models / recommend_ollama_model / pull_ollama_model | 推荐/下载模型 | 已接入；确认、等待和结果显示；未实际下载 |
| start_translation | 独立字幕翻译 | 已接入；语言、端点/密钥/上下文、批量/重试/速率/采样/流式/地址进入原 CLI |
| 集成识别后翻译 | 任务完成后翻译 | 已接入主 CLI 支持字段；批量/采样按保存设置，重试/速率覆盖仅用于独立翻译 |
| get_process_status / get_translation_status / get_logs / get_translation_logs | get_desktop_snapshot → 运行日志 | 已接入；增量游标、未知进度、当前文件/遍次、耗时、筛选/搜索/跟随 |
| cancel_process / cancel_translation / rerun_on_cpu | 取消、CPU 重试 | 已接入；任务互斥、原取消路由、错误保留 |
| console_text_for_copy | LogViewer 复制 / export_desktop_logs | 当前筛选复制与原生导出，密钥遮蔽 |
| run_summary / open_output_folder | 字幕成果 | 已接入；原状态、路径、字幕数/覆盖率/翻译/备注；本次输出预览 |
| check_for_updates / dismiss_update_notification / open_url | 关于与更新 | 已接入手动检查/忽略/发布页面，沿用原现行更新方式 |
| start_update / get_dismissed_update | 旧更新管理逻辑 | 原 GUI 已停用的安装按钮不重新启用；新页手动检查，忽略版本仍写原记录 |
| open_guide / start_process(check_only) | 使用指南 / 环境检查 | 已接入；F1 同指南，检查输出进入日志页 |
| saved_local_provider_notice | 原设置 local→Ollama 迁移 | 由既有设置加载器执行，新表单显示有效 provider |
| 原 GUI 交接 | 两套独立启动入口 | 本轮已移除旧页面注入与交接API；浮光各项配置直接编辑 |
| Ctrl+O / Ctrl+R / Escape / F1 / F5 | 快捷键 | 文件、开始、取消、指南；运行时阻止刷新，弹窗优先处理键盘 |
| 窗口关闭、进程清理、打包 | aura_gui/__main__.py、独立包清单 | 独立入口finally清理，复用上游结束进程；资源独立，UI wheel单独构建 |

字幕成果是当前窗口会话列表。识别结果以 CLI manifest 为准；独立翻译仅展示本次写入文件。原始日志不是完整引擎阶段事件，不能据接收时间或文件存在推断推理质量。
