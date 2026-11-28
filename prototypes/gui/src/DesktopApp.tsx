import { useEffect, useRef, useState } from 'react';
import { Button, Modal, Switch } from '@heroui/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AudioLines, Check, ChevronDown, FileCheck2, FileText, FolderOpen, Play, Settings2, Square, Upload, X } from './icons';
import { IconMotionProvider } from './icons';
import LogViewer, { initialLogView } from './LogViewer';
import type { LogViewState } from './LogViewer';
import { desktop, ensembleOptions, transcriptionOptions, translationChoices, waitForDesktop } from './desktop';
import type { Catalog, DesktopFile, Fields, Option, Outcome, Snapshot, Pass, Workspace } from './desktop';
import type { TaskEvent } from './task-model';
import PassEditor, { defaultPass } from './PassEditor';
import DesktopServices, { TranslationFields } from './DesktopServices';
import { Locale, translate } from './i18n';
import { Choice, Field, Tick } from './DesktopControls';
import { formatDuration } from './task-model';

type Page = 'workspace' | 'logs' | 'results' | 'settings';
type Mode = 'transcribe' | 'ensemble' | 'translate';
const modeNames = { transcribe: 'Transcription Mode', ensemble: 'Ensemble Mode', translate: 'AI SRT Translate' };
const stateNames: Record<string, string> = { idle: '待开始', running: '处理中', completed: '处理结束', error: '处理失败', cancelled: '已取消' };
const outcomeNames: Record<string, string> = { done: '完成', empty: '无字幕', suspect: '需检查', failed: '失败', skipped: '跳过', available: '已生成' };

export default function DesktopApp() {
  const [page, setPage] = useState<Page>('workspace');
  const [mode, setMode] = useState<Mode>('transcribe');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [settings, setSettings] = useState<Fields>({});
  const [language, setLanguage] = useState('zh-CN');
  const t = (text: string) => translate(text, language);
  const [workspace, setWorkspace] = useState<Workspace>({});
  const [presetRestoreErrors, setPresetRestoreErrors] = useState<Record<string, string>>({});
  const [translation, setTranslation] = useState<Fields>({});
  const [ensembleChoice, setEnsembleChoice] = useState<Fields>({});
  const ensembleTranslation = { ...translation, ...ensembleChoice };
  const [mediaFiles, setMediaFiles] = useState<DesktopFile[]>([]);
  const [subtitleFiles, setSubtitleFiles] = useState<DesktopFile[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [logView, setLogView] = useState<LogViewState>(initialLogView);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [preview, setPreview] = useState<{ name: string; text: string } | null>(null);
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [now, setNow] = useState(Date.now());
  const systemReduced = useReducedMotion();
  const reduced = !!systemReduced || !motionEnabled;
  const cursor = useRef(0);
  const taskEpoch = useRef(0);
  const pollRef = useRef<() => Promise<void>>(async () => {});
  const operation = useRef(false);
  const files = mode === 'translate' ? subtitleFiles : mediaFiles;
  const running = snapshot?.status.status === 'running';
  const busy = pending || running;
  const set = (key: string, value: string | number | boolean) => setSettings(previous => ({ ...previous, [key]: value }));
  const setTr = (key: string, value: string | number | boolean) => setTranslation(previous => ({ ...previous, [key]: value }));
  const setEnsembleTr = (key: string, value: string | number | boolean) => key === 'provider' || key === 'model' ? setEnsembleChoice(previous => ({ ...previous, [key]: value })) : setTr(key, value);
  const options = (key: string) => catalog?.options[key] ?? [];
  const supported = !!catalog;

  useEffect(() => {
    document.documentElement.dataset.design = 'aura'; document.documentElement.dataset.theme = 'light'; document.documentElement.className = 'light';
    document.title = 'WhisperJAV · 浮光';
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    async function poll() {
      if (polling || stopped) return;
      polling = true;
      try {
        const next = await desktop<Snapshot>('get_desktop_snapshot', cursor.current);
        if (stopped) return;
        cursor.current = next.cursor;
        setSnapshot(next);
        const changed = taskEpoch.current !== next.started_at;
        taskEpoch.current = next.started_at;
        setEvents(previous => [...(changed ? [] : previous), ...next.events].slice(-4000));
        if (changed) setLogView(initialLogView);
        if (next.results.length) setOutcomes(previous => {
          const merged = new Map(previous.map(result => [result.path, result]));
          next.results.forEach(result => merged.set(result.path, result)); return [...merged.values()];
        });
        setConnected(true);
      } catch (reason) { if (!stopped) { setConnected(false); setError(String(reason)); } }
      finally { polling = false; }
    }
    pollRef.current = poll;
    async function loop() { await poll(); if (!stopped) timer = setTimeout(loop, 600); }
    waitForDesktop().then(async () => {
      const data = await desktop<Catalog>('get_desktop_catalog');
      if (stopped) return;
      if (!data.settings.settings || !data.translation.settings || !data.providers.providers) throw new Error('本地配置读取不完整，请重新打开窗口。');
      setCatalog(data); setSettings({ ...data.settings.settings });
      setLanguage(data.language?.language || 'zh-CN');
      const savedWorkspace = { ...data.workspace };
      // Restore old named presets only when their complete payload can be loaded.
      for (const n of [1, 2] as const) {
        const key = `pass${n}` as 'pass1' | 'pass2';
        const presetName = String(data.settings.settings[`pass${n}Preset`] || '');
        if (!savedWorkspace[key] && presetName) {
          try { const loaded = await desktop<{ preset: Pass & { schemaVersion?: string } }>('load_preset', presetName); savedWorkspace[key] = { ...loaded.preset, presetName, enhanceForVad: loaded.preset.schemaVersion === '1.0.0' ? true : loaded.preset.enhanceForVad ?? true }; }
          catch (reason) { setPresetRestoreErrors(previous => ({ ...previous, [key]: `${presetName}: ${String(reason)}` })); }
        }
      }
      if (stopped) return;
      setWorkspace(savedWorkspace); setMotionEnabled(savedWorkspace.motion !== false);
      const saved = data.translation.settings;
      const tab = data.translation_tabs.state.srt ?? {};
      setEnsembleChoice(translationChoices(data.translation_tabs.state.ensemble, saved));
      setTranslation({ target_language: saved.targetLang || 'english', source_language: 'japanese', tone: saved.tone || 'standard', api_key: '', endpoint: saved.customEndpoint || '', movie_title: saved.movieTitle || '', names: saved.actress || '', movie_plot: saved.plot || '', scene_threshold: saved.sceneThreshold ?? 60, max_batch_size: saved.maxBatchSize || 30, max_retries: 3, rate_limit: 0, stream: true, temperature: saved.temperature ?? 0.5, top_p: saved.topP ?? 0.9, ollama_url: saved.ollamaUrl || '', ...Object.fromEntries(Object.entries(tab).map(([key, value]) => [{ targetLang: 'target_language', sourceLang: 'source_language', customModel: 'model', customEndpoint: 'endpoint', maxBatchSize: 'max_batch_size', maxRetries: 'max_retries', rateLimit: 'rate_limit', sceneThreshold: 'scene_threshold' }[key] ?? key, value])), ...translationChoices(tab, saved) });
      setConnected(true); loop();
    }).catch(reason => { if (!stopped) setError(String(reason)); });
    return () => { stopped = true; clearTimeout(timer); };
  }, []);
  useEffect(() => { document.documentElement.dataset.motion = reduced ? 'reduced' : 'full'; }, [reduced]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 3500); return () => clearTimeout(timer); }, [notice]);

  async function action(callback: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true; setPending(true); setError('');
    try { await callback(); } catch (reason) { setError(String(reason).replace(/^Error: /, '')); }
    finally { operation.current = false; setPending(false); }
  }
  async function addPaths(paths: string[]) {
    const result = await desktop<{ files: DesktopFile[]; rejected: string[] }>('inspect_desktop_paths', paths, mode === 'translate');
    const update = mode === 'translate' ? setSubtitleFiles : setMediaFiles;
    update(previous => [...new Map([...previous, ...result.files].map(file => [file.id, file])).values()]);
    if (result.rejected.length) setError(`${result.rejected.length} 项格式不支持或路径不可用。`);
  }
  useEffect(() => {
    const drop = (event: Event) => { if (!busy) void action(() => addPaths((event as CustomEvent<string[]>).detail)); };
    const dropError = (event: Event) => setError(String((event as CustomEvent<string>).detail));
    window.addEventListener('whisperjav-drop', drop);
    window.addEventListener('whisperjav-drop-error', dropError);
    return () => { window.removeEventListener('whisperjav-drop', drop); window.removeEventListener('whisperjav-drop-error', dropError); };
  }, [busy, mode]);
  const pick = (folder = false) => action(async () => {
    const result = await desktop<{ paths?: string[]; path?: string }>(mode === 'translate' ? folder ? 'select_srt_folder' : 'select_srt_files' : folder ? 'select_folder' : 'select_files');
    await addPaths(result.paths ?? (result.path ? [result.path] : []));
  });
  async function start() {
    await action(async () => {
      if (!supported || !files.length || running || (mode === 'ensemble' && Object.keys(presetRestoreErrors).some(key => key === 'pass1' || settings.pass2Enabled))) return;
      if (!settings.outputToSource && !String(settings.outputDir || '').trim()) throw new Error('请选择输出目录。');
      if ((mode === 'translate' || (mode === 'ensemble' && workspace.translateAfter)) && !(mode === 'ensemble' ? ensembleTranslation.provider : translation.provider)) throw new Error('请选择翻译服务。');
      const inputs = files.map(file => file.path);
      const payload = mode === 'translate' ? { ...translation, inputs, output_dir: settings.outputToSource ? 'source' : settings.outputDir, debug: settings.debugLogging } : mode === 'ensemble' ? { ...ensembleOptions(settings, inputs), pass1: { ...currentPass(1), enabled: true }, pass2: { ...currentPass(2), enabled: !!settings.pass2Enabled }, ...(workspace.translateAfter ? translationOptions(ensembleTranslation) : {}) } : { ...transcriptionOptions(settings, inputs), ...(settings.mode === 'transformers' ? { hf_params: { ...workspace.hf?.params, model_id: workspace.hf?.model || catalog?.models.transformers?.[0]?.id } } : {}) };
      await desktop('start_desktop_task', mode, payload);
      setPage('logs');
      await pollRef.current();
    });
  }

  const saveSettings = () => action(async () => { await desktop('save_gui_settings', settings); await desktop('save_desktop_workspace', { ...workspace, pass1: currentPass(1), pass2: currentPass(2), motion: motionEnabled }); await desktop('save_translation_tab_state', 'srt', { provider: translation.provider, customModel: translation.model, sourceLang: translation.source_language, targetLang: translation.target_language, tone: translation.tone, customEndpoint: translation.endpoint, maxBatchSize: translation.max_batch_size, maxRetries: translation.max_retries, rateLimit: translation.rate_limit, sceneThreshold: translation.scene_threshold }); await desktop('save_translation_tab_state', 'ensemble', { provider: ensembleTranslation.provider, modelOverride: ensembleTranslation.model }); setNotice('设置已保存'); });
  const startButton = <Button className="start-button" isDisabled={!connected || busy || !files.length || !supported || (mode === 'ensemble' && Object.keys(presetRestoreErrors).some(key => key === 'pass1' || settings.pass2Enabled))} onPress={start}><Play size={17} />{t(pending ? '请稍候' : '开始处理')}</Button>;
  const cancelButton = <Button variant="secondary" isDisabled={pending} onPress={() => action(async () => { await desktop('cancel_desktop_task'); await pollRef.current(); })}><Square size={17} />{t('取消任务')}</Button>;
  const configChoice = (key: string, label: string, list: Option[]) => <Choice key={key} label={t(label)} value={settings[key] ?? (key.endsWith('VadVersion') ? '4.0' : '')} options={list} onChange={value => set(key, value)} disabled={busy} />;
  const configTick = (key: string, label: string) => <Tick key={key} label={t(label)} value={settings[key]} onChange={value => set(key, value)} disabled={busy} />;

  function currentPass(n: 1 | 2): Pass {
    if (!catalog) return { pipeline: 'balanced' };
    const saved = workspace[`pass${n}`];
    if (saved) return saved;
    const base = ensembleOptions(settings, []).pass1;
    const row = n === 1 ? base : ensembleOptions(settings, []).pass2;
    return { ...defaultPass(catalog, String(row.pipeline)), ...row, pipeline: String(row.pipeline), xxlExe: catalog.byop?.xxl_exe_path || '', xxlArgs: catalog.byop?.xxl_extra_args || '' } as Pass;
  }
  useEffect(() => {
    if (!catalog || !settings.rememberSettings || Object.keys(presetRestoreErrors).length) return;
    const timer = setTimeout(async () => {
      try {
        await desktop('save_gui_settings', settings);
        await desktop('save_desktop_workspace', { ...workspace, pass1: currentPass(1), pass2: currentPass(2), motion: motionEnabled });
      } catch (reason) { setError(String(reason)); }
    }, 400);
    return () => clearTimeout(timer);
  }, [catalog, settings, workspace, motionEnabled, presetRestoreErrors]);
  function changePass(n: 1 | 2, value: Pass) {
    setPresetRestoreErrors(previous => { const next = { ...previous }; delete next[`pass${n}`]; return next; });
    setWorkspace(previous => ({ ...previous, [`pass${n}`]: value }));
    setSettings(previous => ({ ...previous, ...Object.fromEntries(Object.entries({ Pipeline: value.pipeline, Model: value.model, Sensitivity: value.sensitivity, SceneDetector: value.sceneDetector, SpeechSegmenter: value.speechSegmenter, SpeechEnhancer: value.speechEnhancer, EnhanceForVad: value.enhanceForVad, VadVersion: value.vadVersion, Preset: value.presetName || '' }).filter(([, value]) => value != null).map(([key, value]) => [`pass${n}${key}`, value])) } as Fields));
  }
  function passPanel(n: 1 | 2) { return catalog && <>{presetRestoreErrors[`pass${n}`] && <p role="alert" className="error-text">{t('预设恢复失败，请重新加载或调整该遍配置。')} {presetRestoreErrors[`pass${n}`]}</p>}<PassEditor title={`第 ${n} 遍`} value={currentPass(n)} onChange={value => changePass(n, value)} catalog={catalog} disabled={!!busy} /></>; }
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (event.ctrlKey && event.key.toLowerCase() === 'o') { event.preventDefault(); if (!busy && connected) void pick(); }
      if (event.ctrlKey && event.key.toLowerCase() === 'r') { event.preventDefault(); if (!busy && connected) void start(); }
      if (event.key === 'F1') { event.preventDefault(); void action(async () => { await desktop('open_guide', 'qwen_guide'); }); }
      if (event.key === 'F5' && running) { event.preventDefault(); setNotice('任务运行中，请结束后刷新。'); }
      if (event.key === 'Escape' && running && !pending) void action(async () => { await desktop('cancel_desktop_task'); await pollRef.current(); });
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  });
  const status = snapshot?.status;
  const logFiles = [...new Set(events.map(event => event.fileId).filter((id): id is string => !!id))].map(id => ({ id, name: id }));
  const duration = snapshot?.started_at ? formatDuration((running ? now : snapshot.stopped_at || snapshot.started_at) - snapshot.started_at) : '00:00';
  const transition = { duration: reduced ? 0 : .22, ease: [.22, 1, .36, 1] as const };

  return <Locale.Provider value={language}><IconMotionProvider enabled={!reduced}><div className="prototype variant-aura desktop-app">
    <header className="horizontal-header"><div className="brand"><div className="brand-mark"><AudioLines size={24} /></div><strong>Whisper<span>JAV</span></strong></div><nav className="main-nav" aria-label={t("主导航")}>{([['workspace', '工作台', AudioLines], ['logs', '运行日志', FileText], ['results', '字幕成果', FileCheck2], ['settings', '偏好设置', Settings2]] as const).map(([key, label, Icon]) => <Button variant="ghost" key={key} className={`nav-item ${page === key ? 'selected' : ''}`} aria-current={page === key ? 'page' : undefined} onPress={() => setPage(key)}>{page === key && <motion.span className="nav-selection" layoutId="live-nav" transition={transition} />}<Icon size={19} /><span>{t(label)}</span></Button>)}</nav><span className={`connection-status ${connected ? 'connected' : ''}`}>{t(connected ? '本地已连接' : '连接中')}</span></header>
    {error && <div className="live-error" role="alert"><span>{t(error)}</span><Button variant="ghost" onPress={() => setError('')} aria-label={t("关闭提示")}><X /></Button></div>}
    <AnimatePresence mode="wait" initial={false}><motion.main key={page} initial={{ opacity: 0, y: reduced ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={transition} className="page-content">
      <div className="workspace-heading"><h1>{t(page === 'workspace' ? '新建任务' : page === 'logs' ? '运行日志' : page === 'results' ? '字幕成果' : '偏好设置')}</h1></div>
      {!catalog ? <section className="panel results-empty"><p>{t(error || '正在读取本地配置…')}</p></section> : page === 'workspace' ? <>
        <div className="workspace-grid"><section className="panel config-panel"><div className="panel-heading"><h2>{t('处理方案')}</h2></div><div className="live-modes" role="group" aria-label={t("任务类型")}>{Object.entries(modeNames).map(([key, label]) => <Button variant="ghost" key={key} isDisabled={busy} aria-pressed={mode === key} className={mode === key ? 'selected' : ''} onPress={() => setMode(key as Mode)}>{mode === key && <motion.span className="mode-selection" layoutId="processing-mode" transition={transition} />}<span>{t(label)}</span></Button>)}</div><AnimatePresence mode="wait" initial={false}><motion.div key={mode} className="mode-content" initial={{ opacity: 0, y: reduced ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : -4 }} transition={transition}><div className="config-fields">
          {mode === 'transcribe' ? <><div className="form-grid">{configChoice('mode', '识别流程', options('mode'))}{settings.mode !== 'transformers' && configChoice('sensitivity', '灵敏度', options('sensitivity'))}</div>{settings.mode === 'transformers' ? <PassEditor title="Transformers" standalone value={workspace.hf || defaultPass(catalog, 'transformers')} onChange={hf => setWorkspace(previous => ({ ...previous, hf }))} catalog={catalog} disabled={!!busy} /> : <div className="form-grid model-override">{configTick('modelOverrideEnabled', '指定识别模型')}{settings.modelOverrideEnabled && configChoice('modelOverride', '识别模型', options('modelSelection'))}</div>}</> : mode === 'ensemble' ? <>{passPanel(1)}<div className="form-options">{configTick('pass2Enabled', '启用第二遍识别')}</div>{settings.pass2Enabled && passPanel(2)}<div className="ensemble-options control-action-row">{configChoice('mergeStrategy', '融合策略', options('merge-strategy'))}{configTick('ensembleSerial', '逐个文件完成处理')}</div></> : <TranslationFields value={translation} set={setTr} catalog={catalog} disabled={!!busy} />}
          {mode !== 'translate' && <div className="form-grid language-options">{configChoice('sourceLanguage', '源语言', options('source-language'))}{configChoice('subsLanguage', '字幕语言', options('language'))}</div>}
          {mode === 'ensemble' && <div className="post-translation"><Tick label="任务完成后翻译" value={workspace.translateAfter} disabled={!!busy} onChange={translateAfter => setWorkspace(previous => ({ ...previous, translateAfter }))} />{workspace.translateAfter && <TranslationFields value={ensembleTranslation} set={setEnsembleTr} catalog={catalog} disabled={!!busy} advanced integrated />}</div>}
        </div><Button variant="ghost" className="disclosure" aria-expanded={advanced} onPress={() => setAdvanced(!advanced)}>{t('Transcription Adv. Options')}<ChevronDown /></Button>
        {advanced && <div className="config-fields live-advanced">{mode === 'translate' ? <><div className="form-grid">
          {([['endpoint', '自定义端点'], ['movie_title', '作品标题'], ['names', '人物名称'], ['movie_plot', '情节背景']] as const).map(([key, label]) => <Field key={key} label={t(label)} multiline={key === "names" || key === "movie_plot"} value={translation[key]} onChange={value => setTr(key, value)} disabled={busy} />)}
          {([['scene_threshold', '分场阈值（秒）'], ['max_batch_size', '每批字幕数'], ['max_retries', '最大重试'], ['rate_limit', '每分钟请求上限']] as const).map(([key, label]) => <Field key={key} label={t(label)} type="number" value={translation[key]} onChange={value => setTr(key, Number(value))} disabled={busy} />)}</div><Tick label="流式响应" value={translation.stream} onChange={value => setTr('stream', value)} disabled={busy} />
        </> : <><div className="form-grid">{configChoice('outputFormat', '输出格式', options('outputFormat'))}{configChoice('subsSanitizationGate', '字幕清理门', options('subsSanitizationGate'))}<Field label="模型刷新间隔（音频分钟）" type="number" value={settings.modelRefreshAudioMinutes} onChange={value => set('modelRefreshAudioMinutes', Number(value))} disabled={busy} /><Field label="临时目录" value={settings.tempDir} onChange={value => set('tempDir', value)} disabled={busy} /></div><div className="form-grid form-checks">{configTick('failOnEmpty', '无字幕时视为失败')}{configTick('failOnSuspect', '结果可疑时视为失败')}{configTick('asrTelemetry', '记录识别遥测')}{configTick('offlineMode', '离线使用已下载模型')}{mode === 'transcribe' && configTick('asyncProcessing', '异步处理')}{configTick('keepTemp', '保留临时文件')}</div></>}{configTick('debugLogging', '详细调试日志')}</div>}
        <div className="output-options"><div className="form-options">{configTick('outputToSource', '保存到源文件旁')}{mode !== 'translate' && configTick('skipExisting', '跳过已有字幕')}</div>{!settings.outputToSource && <div className="path-picker control-action-row"><Field label="输出目录" value={settings.outputDir} onChange={value => set('outputDir', value)} disabled={busy} /><Button variant="secondary" isDisabled={busy} onPress={() => action(async () => { const result = await desktop<{ path: string }>('select_output_directory'); set('outputDir', result.path); })}>{t('选择目录')}</Button></div>}</div></motion.div></AnimatePresence></section>
        <section className="panel file-panel"><div className="panel-heading"><h2>{t(mode === 'translate' ? '字幕文件' : '输入文件')} <span className="count-pill">{files.length}</span></h2><Button variant="secondary" onPress={() => pick()} isDisabled={!connected || busy}><Upload size={16} />{t('添加文件')}</Button></div><div className="drop-zone"><Upload size={28} /><strong>{t('拖入文件或文件夹')}</strong><p>{t(mode === 'translate' ? 'SRT 字幕' : '支持项目全部音视频格式')}</p><Button variant="ghost" isDisabled={!connected || busy} onPress={() => pick(true)}>{t('添加文件夹')}</Button></div><div className="file-list">{files.map(file => <div className="file-row" key={file.id}><div className="file-symbol"><FileText size={21} /></div><div className="file-info"><strong title={file.path}>{file.name}</strong><small>{file.directory ? t('文件夹 · 运行时发现媒体') : `${(file.bytes / 1024 / 1024).toFixed(1)} MB`}</small></div><Button variant="ghost" isIconOnly className="icon-button" aria-label={`${t("移除")} ${file.name}`} isDisabled={busy} onPress={() => (mode === 'translate' ? setSubtitleFiles : setMediaFiles)(items => items.filter(item => item.id !== file.id))}><X /></Button></div>)}</div>{!files.length && <div className="empty-message">{t('选择本机文件开始处理')}</div>}<div className="queue-footer"><span>{files.length} {t('项')}</span><Button variant="ghost" isDisabled={busy || !files.length} onPress={() => (mode === 'translate' ? setSubtitleFiles : setMediaFiles)([])}>{t('清空队列')}</Button></div></section></div><div className="workspace-actions">{running ? <><Button variant="secondary" onPress={() => setPage('logs')}>{t('查看运行日志')}</Button>{cancelButton}</> : startButton}</div>
      </> : page === 'logs' ? <div className="logs-page"><section className="panel task-monitor"><div className="monitor-heading"><h2>{t(stateNames[status?.status ?? 'idle'] ?? status?.status ?? '')}</h2>{running ? cancelButton : <Button variant="secondary" onPress={() => setPage('workspace')}>{t('返回工作台')}</Button>}</div><div className="monitor-body"><div className="task-current"><FileText size={20} /><div><strong>{status?.current_file || t('等待任务')}</strong><span>{snapshot ? t(modeNames[snapshot.mode]) : '—'}{status?.pass_total ? ` · ${t("遍次")} ${status.pass_number} / ${status.pass_total}` : ''}</span></div></div><div className="monitor-metrics"><div><span>{t(snapshot?.mode === 'translate' ? '已完成文件进度' : '总体进度')}</span><strong>{status?.progress == null ? t('等待上报') : `${status.progress}%`}</strong></div><div><span>{t('当前文件 / 总数')}</span><strong>{status?.files_current ?? 0}<small> / {status?.files_total ?? 0}</small></strong></div><div><span>{t('已用时间')}</span><strong>{duration}</strong></div><div><span>{t('最近日志')}</span><strong>{events.length ? `${formatDuration(now - events.at(-1)!.time)} ${t("前")}` : '—'}</strong></div></div><div className={`monitor-progress ${running && status?.progress == null ? 'indeterminate' : ''}`} role="progressbar" aria-label={t("任务进度")} aria-valuenow={status?.progress ?? undefined} aria-valuetext={status?.progress == null ? t('等待后端上报') : `${status.progress}%`}><div style={{ width: status?.progress == null ? running ? '20%' : '0%' : `${status.progress}%` }} /></div>{(status?.error || status?.reason || status?.working_folder_in_use) && <div className="monitor-message error" role="alert">{status.working_folder_in_use || status.error || status.reason}</div>}{status?.exit_code === 3 && <Button variant="secondary" isDisabled={busy} onPress={() => action(async () => { await desktop('retry_desktop_cpu'); await pollRef.current(); })}>{t('本次使用 CPU 重试')}</Button>}</div></section><p className="quiet">{t('日志时间为接收时间；阶段以进程输出为准。保留最近 4,000 条，识别任务的完整日志保存在输出目录。')}</p><LogViewer events={events} files={logFiles} view={logView} onChange={update => setLogView(previous => ({ ...previous, ...update }))} notify={setNotice} onExport={text => action(async () => { const result = await desktop<{ cancelled?: boolean }>('export_desktop_logs', text); if (!result.cancelled) setNotice('日志已导出'); })} /></div> : page === 'results' ? <section className="panel results-panel">{outcomes.length ? outcomes.map(result => <div className={`live-outcome outcome-${result.state}`} key={result.path}><div><strong>{result.path.split(/[\\/]/).at(-1)}</strong><span className="outcome-state">{t(outcomeNames[result.state] || result.state)}</span><p>{t(result.detail || result.error || '')}</p><small>{result.subtitle_count != null ? `${result.subtitle_count} ${t("条字幕")} · ` : ''}{t('里程')}：{t(result.coverage === 'ok' ? '正常' : result.coverage === 'low' ? '偏低' : '未评估')}{result.coverage_ratio != null ? ` ${Math.round(result.coverage_ratio * 100)}%` : ''}{result.translation ? ` · ${t("翻译")}：${t(result.translation)}` : ''}</small>{result.notes?.map(note => <p key={note}>{note}</p>)}</div><div className="live-result-actions">{(['output', 'translated_output'] as const).map(key => result[key + '_available' as keyof Outcome] && result[key] ? <Button variant="secondary" key={key} onPress={() => action(async () => { const content = await desktop<{ text: string }>('read_desktop_subtitle', result[key]); setPreview({ name: result[key]!, text: content.text }); })}>{t(key === 'output' ? '预览字幕' : '预览译文')}</Button> : null)}{result.output_available && <Button variant="ghost" onPress={() => action(async () => { await desktop('open_output_folder', result.output!.replace(/[\\/][^\\/]*$/, '')); })}><FolderOpen size={17} />{t('输出目录')}</Button>}</div></div>) : <div className="results-empty"><FileCheck2 size={32} /><h2>{t('暂无字幕成果')}</h2><p>{t('真实任务结束后，在这里查看结果与字幕。')}</p></div>}</section> : <><section className="panel preferences"><h2>{t('界面与设置')}</h2><Choice label="界面语言" value={language} options={[{ id: 'zh-CN', label: '简体中文' }, { id: 'en', label: 'English' }]} onChange={next => action(async () => { await desktop('set_ui_language', next); setLanguage(next); set('uiLanguage', next); })} /><div className="preference-row"><div><strong>{t('界面动画')}</strong><p>{t('遵循系统的减少动态效果设置。')}</p></div><Switch isSelected={motionEnabled} onChange={setMotionEnabled} aria-label={t("界面动画")}><Switch.Content><Switch.Control><Switch.Thumb /></Switch.Control></Switch.Content></Switch></div><div className="preference-row"><div><strong>{t('自动记住处理配置')}</strong><p>{t('修改参数后自动保存，启动时恢复。')}</p></div><Switch isSelected={!!settings.rememberSettings} isDisabled={!!busy} aria-label={t('自动记住处理配置')} onChange={value => action(async () => { await desktop('save_gui_settings', { rememberSettings: value }); set('rememberSettings', value); })}><Switch.Content><Switch.Control><Switch.Thumb /></Switch.Control></Switch.Content></Switch></div><div className="preference-row"><div><strong>{t('保存处理配置')}</strong><p>{t('浮光配置独立保存；密钥保留在本次会话。')}</p></div><Button variant="secondary" isDisabled={busy || !connected} onPress={saveSettings}>{t('保存设置')}</Button></div></section><DesktopServices catalog={catalog} value={translation} set={setTr} disabled={!!busy} action={action} checkEnvironment={() => action(async () => { await desktop('start_desktop_check'); setPage('logs'); await pollRef.current(); })} /></>}
    </motion.main></AnimatePresence><Modal.Backdrop isOpen={!!preview} onOpenChange={open => { if (!open) setPreview(null); }}><Modal.Container size="lg"><Modal.Dialog><Modal.CloseTrigger><X size={20} /></Modal.CloseTrigger><Modal.Header><Modal.Heading>{t('字幕预览')}</Modal.Heading></Modal.Header><Modal.Body><p className="quiet">{preview?.name}</p><pre className="live-subtitle">{preview?.text}</pre></Modal.Body></Modal.Dialog></Modal.Container></Modal.Backdrop><div className="toast-region" role="status">{notice && <div className="app-notice"><Check />{t(notice)}</div>}</div>
  </div></IconMotionProvider></Locale.Provider>;
}

function translationOptions(value: Fields) {
  return { translate: true, translate_provider: value.provider, translate_target: value.target_language, translate_tone: value.tone, translate_model: value.model, translate_api_key: value.api_key, translate_title: value.movie_title, translate_actress: value.names, translate_plot: value.movie_plot, translate_endpoint: value.endpoint, translate_stream: value.stream, translate_ollama_url: value.ollama_url };
}
