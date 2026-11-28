import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Button, Checkbox, Input, Label, ListBox, Modal, Select, Slider, Switch, Tabs, TextField, Tooltip } from '@heroui/react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { ArrowDownToLine, ArrowLeft, ArrowRight, AudioLines, Check, CheckCheck, ChevronDown, ChevronRight, CircleHelp, FileAudio2, FileCheck2, FileText, Film, FolderOpen, Headphones, Layers3, LayoutGrid, Moon, Pause, Play, Plus, RotateCcw, Save, Settings2, SlidersHorizontal, Sparkles, Square, Sun, Trash2, Upload, X } from './icons';
import type { AppIcon } from './icons';
import { IconMotionProvider } from './icons';
import TaskMonitor from './TaskMonitor';
import LogViewer, { initialLogView } from './LogViewer';
import type { LogViewState } from './LogViewer';
import { demoEvents, fileProgress } from './task-model';
import type { Scenario, TaskEvent, TaskState } from './task-model';

type Variant = 'studio' | 'midnight' | 'aura';
type Page = 'workspace' | 'logs' | 'results' | 'settings';
type Mode = 'transcribe' | 'ensemble' | 'translate';
type RunState = TaskState;
type MediaItem = { id: string; name: string; size: string; duration: string; kind: 'video' | 'audio' | 'subtitle' };
type Result = { id: string; name: string; model: string; mode: Mode; time: string };
type SavedPreset = { id: string; label: string; model: string; sensitivity: string };

const concepts: Record<Variant, { name: string; en: string; label: string; note: string; Icon: AppIcon }> = {
  studio: { name: '晴昼', en: 'STUDIO', label: '明亮 · 清晰 · 轻快', note: '侧栏导航，文件与参数并排。短距离淡入与轻快的选中反馈。', Icon: Sun },
  midnight: { name: '夜航', en: 'MIDNIGHT', label: '沉静 · 专注 · 利落', note: '横向导航，宽幅队列与独立运行监控。快速水平切换与锐利的进度反馈。', Icon: Moon },
  aura: { name: '浮光', en: 'AURA', label: '柔和 · 轻盈 · 流动', note: '浮动导航，配置先行，文件卡片展开。柔和弹簧与连续的面板过渡。', Icon: Sparkles },
};
const initialFiles: MediaItem[] = [
  { id: 'sample-1', name: '海边散步 · 第一章.mp4', size: '428 MB', duration: '12:48', kind: 'video' },
  { id: 'sample-2', name: '周末访谈.wav', size: '86 MB', duration: '08:32', kind: 'audio' },
  { id: 'sample-3', name: '城市漫游 · 黄昏.mov', size: '312 MB', duration: '09:16', kind: 'video' },
];
const modeLabels: Record<Mode, string> = { transcribe: '语音转录', ensemble: '双遍融合', translate: '字幕翻译' };
const basePresets: SavedPreset[] = [
  { id: 'daily', label: '日常转录', model: 'whisper', sensitivity: 'balanced' },
  { id: 'quality', label: '高精度优先', model: 'qwen', sensitivity: 'aggressive' },
  { id: 'fast', label: '快速预览', model: 'faster', sensitivity: 'conservative' },
];
const subtitleLines = [
  ['00:00:01,200 → 00:00:04,600', '沿着海岸慢慢走，听见风经过树梢。'],
  ['00:00:05,100 → 00:00:08,400', '今天的光线很好，我们再往前走一段。'],
  ['00:00:09,000 → 00:00:12,200', '把这段声音留下来，等以后再听。'],
];
const modelLabels: Record<string, string> = { whisper: 'Whisper large-v3', qwen: 'Qwen3-ASR', faster: 'Faster Whisper', cohere: 'Cohere ASR' };
const fileKinds = { video: Film, audio: FileAudio2, subtitle: FileText };
const ease = [0.22, 1, 0.36, 1] as const;

function initialVariant(): Variant {
  const value = new URLSearchParams(location.search).get('design');
  return value === 'studio' || value === 'midnight' ? value : 'aura';
}

function Choice({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (value: string) => void; options: { id: string; label: string }[]; disabled?: boolean }) {
  return <Select className="field-select" value={value} onChange={v => onChange(String(v))} isDisabled={disabled}>
    <Label>{label}</Label>
    <Select.Trigger><Select.Value /><Select.Indicator><ChevronDown size={16} /></Select.Indicator></Select.Trigger>
    <Select.Popover><ListBox>{options.map(item => <ListBox.Item key={item.id} id={item.id} textValue={item.label}><Label>{item.label}</Label><ListBox.ItemIndicator><Check size={16} /></ListBox.ItemIndicator></ListBox.Item>)}</ListBox></Select.Popover>
  </Select>;
}

function IconButton({ label, children, onPress, disabled }: { label: string; children: ReactNode; onPress: () => void; disabled?: boolean }) {
  return <Tooltip delay={500} closeDelay={100}><Tooltip.Trigger<'button'> render={props => <button {...props} type="button" className="button button--ghost icon-button" aria-label={label} onClick={onPress} disabled={disabled} />}>{children}</Tooltip.Trigger><Tooltip.Content>{label}</Tooltip.Content></Tooltip>;
}

function CheckOption({ label, selected, onChange, disabled }: { label: string; selected: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <Checkbox isSelected={selected} onChange={onChange} isDisabled={disabled}><Checkbox.Content><Checkbox.Control><Checkbox.Indicator><Check size={15} /></Checkbox.Indicator></Checkbox.Control><Label>{label}</Label></Checkbox.Content></Checkbox>;
}

function Brand() {
  return <div className="brand"><div className="brand-mark"><AudioLines size={24} /></div><div><strong>Whisper<span>JAV</span></strong></div></div>;
}

function Waveform({ active = false, small = false }: { active?: boolean; small?: boolean }) {
  return <div className={`waveform ${active ? 'active' : ''} ${small ? 'small' : ''}`} aria-hidden="true">
    {Array.from({ length: small ? 22 : 62 }, (_, i) => <i key={i} style={{ '--wave-height': `${18 + ((i * 17 + i * i * 3) % 67)}%`, '--wave-delay': `${-(i % 11) * .13}s` } as CSSProperties} />)}
  </div>;
}

export default function App() {
  const [variant, setVariant] = useState<Variant>(initialVariant);
  const [page, setPage] = useState<Page>('workspace');
  const [mode, setMode] = useState<Mode>('transcribe');
  const [files, setFiles] = useState<MediaItem[]>(initialFiles);
  const [subtitleFiles, setSubtitleFiles] = useState<MediaItem[]>([{ id: 'sub-1', name: '海边散步 · 字幕.srt', size: '12 KB', duration: '86 条', kind: 'subtitle' }]);
  const [model, setModel] = useState('whisper');
  const [secondModel, setSecondModel] = useState('cohere');
  const [sensitivity, setSensitivity] = useState('balanced');
  const [language, setLanguage] = useState('auto');
  const [provider, setProvider] = useState('local');
  const [target, setTarget] = useState('zh');
  const [preset, setPreset] = useState('daily');
  const [presets, setPresets] = useState(basePresets);
  const [sameFolder, setSameFolder] = useState(true);
  const [skipExisting, setSkipExisting] = useState(true);
  const [cleanAudio, setCleanAudio] = useState(false);
  const [threshold, setThreshold] = useState(50);
  const [advanced, setAdvanced] = useState(false);
  const [run, setRun] = useState<RunState>('idle');
  const [scenario, setScenario] = useState<Scenario>('normal');
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const eventProgress = useRef(-1);

  const [progress, setProgress] = useState(0);
  const [jobFiles, setJobFiles] = useState<MediaItem[]>([]);
  const [jobMode, setJobMode] = useState<Mode>('transcribe');
  const [results, setResults] = useState<Result[]>([]);
  const [logView, setLogView] = useState<LogViewState>(initialLogView);
  const [modal, setModal] = useState<'compare' | 'import' | 'preset' | 'help' | null>(null);
  const [preview, setPreview] = useState<Result | null>(null);
  const [presetName, setPresetName] = useState('我的转录方案');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const [importError, setImportError] = useState('');
  const [showMotion, setShowMotion] = useState(true);
  const [compact, setCompact] = useState(false);
  const [autoLogs, setAutoLogs] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const runRef = useRef(run);
  const completed = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduceSystem = useReducedMotion();
  const reduced = reduceSystem || !showMotion;
  const busy = run === 'running' || run === 'paused';
  runRef.current = run;
  const activeFiles = mode === 'translate' ? subtitleFiles : files;
  const activeIndex = Math.min(Math.floor(progress / 100 * jobFiles.length), Math.max(0, jobFiles.length - 1));
  const transition = reduced ? { duration: 0 } : variant === 'aura' ? { type: 'spring' as const, stiffness: 290, damping: 31 } : { duration: variant === 'midnight' ? .2 : .3, ease };
  const motionProps = { initial: reduced ? false as const : { opacity: 0, x: variant === 'midnight' ? 18 : 0, y: variant === 'midnight' ? 0 : 12, scale: variant === 'aura' ? .985 : 1 }, animate: { opacity: 1, x: 0, y: 0, scale: 1 }, exit: { opacity: 0, y: reduced ? 0 : -6 }, transition };

  useEffect(() => {
    document.documentElement.dataset.design = variant;
    document.documentElement.dataset.theme = variant === 'midnight' ? 'dark' : 'light';
    document.documentElement.className = variant === 'midnight' ? 'dark' : 'light';
    document.title = `WhisperJAV · ${concepts[variant].name}原型`;
    const url = new URL(location.href); url.searchParams.set('design', variant); history.replaceState(null, '', url);
  }, [variant]);
  useEffect(() => { document.documentElement.dataset.motion = reduced ? 'reduced' : 'full'; }, [reduced]);
  useEffect(() => { window.scrollTo(0, 0); }, [page]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  useEffect(() => {
    if (run !== 'running' || scenario === 'waiting') return;
    const timer = setInterval(() => { if (runRef.current === 'running') setProgress(value => Math.min(scenario === 'failure' ? 42 : 100, value + 2)); }, 220);
    return () => clearInterval(timer);
  }, [run, scenario]);
  useEffect(() => {
    if (!startedAt || !jobFiles.length || scenario === 'waiting' || progress <= eventProgress.current) return;
    const next = demoEvents(progress, eventProgress.current, jobFiles, jobMode, scenario, Date.now());
    eventProgress.current = progress;
    if (next.length) setEvents(items => [...items, ...next].slice(-1000));
    const finished = next.filter(event => event.id.startsWith('file-done-'));
    if (finished.length) setResults(items => [...finished.map(event => {
      const file = jobFiles.find(item => item.id === event.fileId)!;
      return { id: `${file.id}-${startedAt}`, name: file.name.replace(/\.[^.]+$/, '') + (jobMode === 'translate' ? '.zh.srt' : '.srt'), model: jobMode === 'translate' ? '本地翻译' : modelLabels[model], mode: jobMode, time: new Date(event.time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) };
    }), ...items]);
    if (scenario === 'failure' && progress >= 42 && run === 'running') {
      runRef.current = 'error'; setRun('error');
    }
  }, [progress, startedAt, jobFiles, jobMode, scenario, run, model]);
  useEffect(() => {
    if (progress < 100 || run !== 'running' || completed.current) return;
    completed.current = true;
    setRun('done');
    setEvents(items => [...items, { id: 'run-done', time: Date.now(), level: 'info', stage: '任务完成', message: `已完成 ${jobFiles.length} 个文件` }]);
  }, [progress, run, jobFiles, jobMode, model]);

  function notify(text: string) {
    setNotice(text); if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setNotice(''), 3200);
  }
  function setDesign(next: Variant) { setVariant(next); }
  function updateFiles(update: (items: MediaItem[]) => MediaItem[]) { if (mode === 'translate') setSubtitleFiles(update); else setFiles(update); }
  function importFiles(input: FileList | File[]) {
    if (busy) return;
    const accepted = Array.from(input).filter(file => mode === 'translate' ? /\.(srt|vtt)$/i.test(file.name) : /\.(mp4|mkv|mov|webm|avi|mp3|wav|flac|m4a|ogg)$/i.test(file.name));
    if (!accepted.length) { setImportError(mode === 'translate' ? '请选择 SRT 或 VTT 字幕文件。' : '请选择 MP4、MKV、MOV、WAV、MP3 等音视频文件。'); setModal('import'); return; }
    setImportError('');
    updateFiles(previous => [...previous, ...accepted.map((file, i): MediaItem => ({ id: `local-${Date.now()}-${i}`, name: file.name, size: file.size >= 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`, duration: '待分析', kind: mode === 'translate' ? 'subtitle' : /\.(mp3|wav|flac|m4a|ogg)$/i.test(file.name) ? 'audio' : 'video' }))]);
    resetTask(); setModal(null); notify(`已加入 ${accepted.length} 个文件，仅在本地展示`);
  }
  function addExample() {
    const stamp = Date.now();
    updateFiles(previous => [...previous, { id: `extra-${stamp}`, name: mode === 'translate' ? `访谈片段 ${previous.length + 1}.srt` : `自然录音 ${previous.length + 1}.wav`, size: mode === 'translate' ? '8 KB' : '42 MB', duration: mode === 'translate' ? '54 条' : '04:26', kind: mode === 'translate' ? 'subtitle' : 'audio' }]);
    resetTask(); setImportError(''); setModal(null); notify('示例素材已加入');
  }
  function choosePreset(id: string) { const found = presets.find(item => item.id === id); if (found) { setPreset(id); setModel(found.model); setSensitivity(found.sensitivity); } }
  function start() {
    if (!activeFiles.length || busy) return;
    const now = Date.now(); eventProgress.current = -1;
    setStartedAt(now); setEvents([{ id: 'run-start', time: now, level: 'info', stage: '开始任务', message: `已接收 ${activeFiles.length} 个文件`, detail: '本次为模拟执行，素材内容不会上传或推理。' }]);
    completed.current = false; setJobFiles([...activeFiles]); setJobMode(mode); setProgress(0); setRun('running');
    setLogView(initialLogView);
    if (autoLogs) setPage('logs');
  }
  function cancel() { runRef.current = 'cancelled'; setRun('cancelled'); setEvents(items => [...items, { id: `cancel-${Date.now()}`, time: Date.now(), level: 'info', stage: '任务停止', message: '任务已取消，日志已保留' }]); }
  function pauseOrResume() {
    const paused = run === 'running';
    runRef.current = paused ? 'paused' : 'running'; setRun(paused ? 'paused' : 'running');
    setEvents(items => [...items, { id: `state-${Date.now()}`, time: Date.now(), level: 'info', stage: '任务控制', message: paused ? '任务已暂停' : '任务已继续' }]);
  }
  function resetTask() { setLogView(initialLogView); setRun('idle'); setProgress(0); setStartedAt(0); setEvents([]); setJobFiles([]); eventProgress.current = -1; }
  function download(result: Result) {
    const text = subtitleLines.map(([time, line], i) => `${i + 1}\n${time.replace('→', '-->')}\n${line}\n`).join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = result.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('已导出示例 SRT');
  }

  const nav = <nav className="main-nav" aria-label="主导航">{([
    ['workspace', '工作台', AudioLines], ['logs', '运行日志', FileText], ['results', '字幕成果', FileCheck2], ['settings', '偏好设置', Settings2],
  ] as const).map(([key, label, Icon]) => <Button key={key} variant="ghost" className={`nav-item ${page === key ? 'selected' : ''}`} onPress={() => setPage(key)} aria-label={label} aria-current={page === key ? 'page' : undefined}>
    {page === key && <motion.span className="nav-selection" layoutId={`nav-${variant}`} transition={transition} />}
    <Icon size={19} trigger="parent" /><span>{label}</span>{key === 'results' && results.length > 0 && <b className="nav-count">{results.length}</b>}
  </Button>)}</nav>;

  const configPanel = <section className="panel config-panel" aria-label="任务配置">
    <div className="panel-heading"><div className="heading-with-icon"><span className="section-icon"><SlidersHorizontal size={18} /></span><h2>转录方案</h2></div><IconButton label="保存当前方案" onPress={() => setModal('preset')} disabled={busy}><Save trigger="parent" size={17} /></IconButton></div>
    <Tabs selectedKey={mode} onSelectionChange={key => { if (!busy) { setMode(key as Mode); resetTask(); } }} className="mode-tabs">
      <Tabs.List aria-label="任务类型">{(Object.keys(modeLabels) as Mode[]).map(key => <Tabs.Tab id={key} key={key} isDisabled={busy}>{modeLabels[key]}<Tabs.Indicator /></Tabs.Tab>)}</Tabs.List>
    </Tabs>
    <AnimatePresence mode="wait" initial={false}><motion.div key={mode} {...motionProps} className="config-fields">
      {mode === 'translate' ? <>
        <Choice label="翻译服务" value={provider} onChange={setProvider} disabled={busy} options={[{ id: 'local', label: '本地模型 · Ollama' }, { id: 'openai', label: 'OpenAI 兼容服务' }, { id: 'deepseek', label: 'DeepSeek' }]} />
        <Choice label="目标语言" value={target} onChange={setTarget} disabled={busy} options={[{ id: 'zh', label: '简体中文' }, { id: 'en', label: '英语' }, { id: 'ja', label: '日语' }]} />
      </> : <>
        <Choice label="预设方案" value={preset} onChange={choosePreset} disabled={busy} options={presets} />
        <Choice label={mode === 'ensemble' ? '第一遍 · 识别模型' : '识别模型'} value={model} onChange={setModel} disabled={busy} options={Object.entries(modelLabels).map(([id, label]) => ({ id, label }))} />
        {mode === 'ensemble' && <Choice label="第二遍 · 补充模型" value={secondModel} onChange={setSecondModel} disabled={busy} options={Object.entries(modelLabels).map(([id, label]) => ({ id, label }))} />}
        <div className="two-fields"><Choice label="源语言" value={language} onChange={setLanguage} disabled={busy} options={[{ id: 'auto', label: '自动检测' }, { id: 'ja', label: '日语' }, { id: 'zh', label: '中文' }, { id: 'en', label: '英语' }]} /><Choice label="灵敏度" value={sensitivity} onChange={setSensitivity} disabled={busy} options={[{ id: 'conservative', label: '保守' }, { id: 'balanced', label: '均衡' }, { id: 'aggressive', label: '灵敏' }]} /></div>
      </>}
    </motion.div></AnimatePresence>
    <Button variant="ghost" className="disclosure" aria-expanded={advanced} aria-controls="advanced-settings" onPress={() => setAdvanced(!advanced)}><div><Settings2 size={15} />详细参数</div><motion.span animate={{ rotate: advanced ? 180 : 0 }} transition={transition}><ChevronDown size={16} /></motion.span></Button>
    <AnimatePresence initial={false}>{advanced && <motion.div id="advanced-settings" className="advanced-panel" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={transition}>
      <Slider value={threshold} onChange={value => setThreshold(Number(value))} minValue={0} maxValue={100} step={5} isDisabled={busy} aria-label="语音检测阈值"><div className="slider-label"><Label>语音检测阈值</Label><Slider.Output /></div><Slider.Track><Slider.Fill /><Slider.Thumb /></Slider.Track></Slider>
      <CheckOption label="增强人声，减少背景干扰" selected={cleanAudio} onChange={setCleanAudio} disabled={busy} />
    </motion.div>}</AnimatePresence>
    <div className="output-options"><div className="output-label"><FolderOpen trigger="parent" size={16} /><span>输出设置</span><span className="format-badge">SRT</span></div>
      <CheckOption label="保存到源文件旁" selected={sameFolder} onChange={setSameFolder} disabled={busy} />
      {!sameFolder && <div className="destination-preview">演示输出 / WhisperJAV</div>}
      <CheckOption label="跳过已有字幕的文件" selected={skipExisting} onChange={setSkipExisting} disabled={busy} />
    </div>
  </section>;

  const filePanel = <section className={`panel file-panel ${dragging ? 'dragging' : ''}`} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }} onDrop={event => { event.preventDefault(); setDragging(false); importFiles(event.dataTransfer.files); }}>
    <div className="panel-heading"><div className="heading-with-icon"><span className="section-icon"><Layers3 size={18} /></span><h2>{mode === 'translate' ? '字幕文件' : '素材队列'}</h2><span className="count-pill">{activeFiles.length}</span></div><Button variant="ghost" size="sm" className="text-action" onPress={() => setModal('import')} isDisabled={busy}><Plus size={16} />添加文件</Button></div>
    <Button variant="ghost" aria-label="添加或拖入素材" className={`drop-zone ${activeFiles.length ? '' : 'empty'}`} onPress={() => setModal('import')} isDisabled={busy}>
      <div className="upload-icon"><Upload trigger="parent" size={24} /></div><div><strong>{dragging ? '松开以加入队列' : '拖入文件，或点击选择'}</strong><p>{mode === 'translate' ? 'SRT / VTT' : 'MP4 / MKV / MOV / WAV / MP3'}</p></div>
    </Button>
    <div className="queue-columns"><span>文件名称</span><span>时长 / 大小</span><span>状态</span></div>
    <div className="file-list"><AnimatePresence initial={false}>{activeFiles.map((file, i) => {
      const Icon = fileKinds[file.kind];
      const inJob = jobFiles.some(item => item.id === file.id) && mode === jobMode;
      const finished = inJob && (run === 'done' || (run !== 'idle' && fileProgress(progress, i, jobFiles.length) === 100));
      const processing = inJob && busy && i === activeIndex;
      const stopped = inJob && i === activeIndex && (run === 'error' || run === 'cancelled');
      return <motion.div layout={!reduced} key={file.id} className={`file-row ${processing ? 'processing' : ''}`} initial={{ opacity: 0, y: 14, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: reduced ? 0 : -24, scale: .96 }} transition={transition}>
        <div className={`file-symbol ${file.kind}`}><Icon size={21} /></div><div className="file-info"><strong title={file.name}>{file.name}</strong><small>{file.kind === 'video' ? 'VIDEO' : file.kind === 'audio' ? 'AUDIO' : 'SUBTITLE'} <span>·</span> {file.size}</small></div>
        <span className="file-duration">{file.duration}</span><span className={`file-state ${finished ? 'finished' : ''} ${processing ? 'in-progress' : ''} ${stopped && run === 'error' ? 'error-text' : ''}`}>{finished ? <><Check size={13} />已完成</> : stopped ? run === 'error' ? '失败' : '已取消' : processing ? <><span className="status-dot" />{run === 'paused' ? '已暂停' : '处理中'}</> : '待处理'}</span>
        <IconButton label={`移除 ${file.name}`} onPress={() => { updateFiles(items => items.filter(item => item.id !== file.id)); resetTask(); }} disabled={busy}><X size={15} /></IconButton>
      </motion.div>;
    })}</AnimatePresence></div>
    {!activeFiles.length && <div className="empty-message"><Headphones size={24} /><p>尚未添加文件</p><Button size="sm" variant="secondary" onPress={addExample}>试用示例素材</Button></div>}
    <div className="queue-footer"><span><CheckCheck size={15} />{activeFiles.length} 个文件</span><Button size="sm" variant="ghost" isDisabled={busy || !activeFiles.length} onPress={() => { updateFiles(() => []); resetTask(); }}><Trash2 size={14} />清空队列</Button></div>
  </section>;

  const taskActions = busy ? <><Button variant="secondary" onPress={pauseOrResume}>{run === 'paused' ? <Play trigger="parent" size={17} /> : <Pause size={17} />}{run === 'paused' ? '继续' : '暂停'}</Button><IconButton label="取消任务" onPress={cancel}><Square size={17} /></IconButton></> : run === 'done' ? <><Button variant="ghost" onPress={resetTask}><RotateCcw trigger="parent" size={16} />新任务</Button><Button className="start-button" onPress={() => setPage('results')}>查看成果<ArrowRight size={17} /></Button></> : <Button className="start-button" onPress={start} isDisabled={!activeFiles.length}><Play trigger="parent" size={17} />{run === 'cancelled' || run === 'error' ? '重新开始' : '开始处理'}<span className="button-count">{activeFiles.length}</span></Button>;
  function updateLogView(update: Partial<LogViewState>) { setLogView(previous => ({ ...previous, ...update })); }
  function openLogs(issues = false) {
    if (issues) updateLogView({ level: 'issues', file: 'all', query: '', scrollTop: 0 });
    setPage('logs');
  }
  const runPanel = <TaskMonitor run={run} progress={progress} files={run === 'idle' ? activeFiles : jobFiles} mode={run === 'idle' ? mode : jobMode} events={events} startedAt={startedAt} scenario={scenario} onScenarioChange={value => { resetTask(); setScenario(value); }} actions={taskActions} onOpenLogs={openLogs} reduced={!!reduced} logPage />;

  return <IconMotionProvider enabled={!reduced}><LayoutGroup><div className={`prototype variant-${variant} ${compact ? 'compact' : ''}`}>
    <div className="review-bar"><div className="review-brand"><span className="review-dot" />界面探索 <span className="review-divider">/</span><span>交互原型 · 模拟任务</span></div><div className="concept-switcher" role="group" aria-label="选择原型">{(Object.keys(concepts) as Variant[]).map((key, i) => <Button key={key} variant="ghost" className={`concept-tab ${variant === key ? 'active' : ''}`} aria-pressed={variant === key} onPress={() => setDesign(key)}>{variant === key && <motion.span className="concept-selection" layoutId="concept" transition={transition} />}<span className={`concept-color ${key}`} /><span>{String(i + 1).padStart(2, '0')} {concepts[key].name}</span></Button>)}</div><Button size="sm" variant="ghost" className="compare-button" onPress={() => setModal('compare')}><LayoutGrid size={15} />比较方案</Button></div>
    <AnimatePresence mode="wait" initial={false}><motion.div key={variant} className="app-shell" {...motionProps}>
      {variant === 'studio' ? <aside className="sidebar"><Brand />{nav}<div className="sidebar-bottom"><Button variant="ghost" className="help-link" onPress={() => setModal('help')}><CircleHelp size={17} />使用指南<ArrowRight size={14} /></Button></div></aside> : <header className="horizontal-header"><Brand />{nav}<IconButton label="使用指南" onPress={() => setModal('help')}><CircleHelp size={20} /></IconButton></header>}
      <div className="main-area">
        {busy && page !== 'workspace' && page !== 'logs' && <motion.div className="background-task" initial={{ opacity: 0, y: reduced ? 0 : -8 }} animate={{ opacity: 1, y: 0 }} transition={transition}><span className="status-dot" /><span>{run === 'paused' ? '已暂停' : '处理中'} · {jobFiles.length} 个文件</span><span>{scenario === 'waiting' ? '等待更新' : `${progress}%`}</span><Button variant="ghost" size="sm" onPress={() => setPage('workspace')}>查看任务<ArrowRight size={14} /></Button></motion.div>}
        <AnimatePresence mode="wait" initial={false}><motion.main key={page} {...motionProps} className="page-content">
          {page === 'workspace' ? <>
            <div className="workspace-heading"><h1>{variant === 'studio' ? '转录工作台' : variant === 'midnight' ? '任务控制台' : '新建任务'}</h1></div>
            {variant === 'midnight' && <div className="session-overview"><div><span>队列文件</span><strong>{String(activeFiles.length).padStart(2, '0')}<small>个</small></strong></div><div><span>当前引擎</span><strong>{mode === 'translate' ? 'Local LLM' : modelLabels[model]}</strong></div><div><span>执行方式</span><strong>{modeLabels[mode]}<small> / 本地</small></strong></div><Waveform active={run === 'running' && !reduced} /></div>}
            <div className="workspace-grid">{filePanel}{configPanel}<div className="workspace-actions">{taskActions}</div></div>
          </> : page === 'logs' ? <>
            <div className="workspace-heading"><h1>运行日志</h1><Button variant="secondary" onPress={() => setPage('workspace')}><ArrowLeft size={16} />返回工作台</Button></div>
            <div className="logs-page">{runPanel}<LogViewer events={events} files={run === 'idle' ? activeFiles : jobFiles} view={logView} onChange={updateLogView} notify={notify} /></div>
          </> : page === 'results' ? <>
            <div className="workspace-heading"><h1>字幕成果</h1><Button variant="secondary" onPress={() => setPage('workspace')}><Plus size={16} />新建任务</Button></div>
            <section className="panel results-panel"><div className="panel-heading"><h2>本次会话 <span className="count-pill">{results.length}</span></h2><span className="quiet">示例字幕</span></div>{results.length ? results.map((result, i) => <motion.div key={result.id} className="result-row" initial={{ opacity: 0, y: reduced ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...transition, delay: reduced ? 0 : Math.min(i * .04, .2) }}><div className="file-symbol subtitle"><FileCheck2 size={22} /></div><div className="file-info"><strong>{result.name}</strong><small>{result.model} · {modeLabels[result.mode]} · {result.time}</small></div><span className="success-label"><Check size={14} />已完成</span><Button variant="secondary" size="sm" onPress={() => setPreview(result)}>预览字幕</Button><IconButton label={`导出 ${result.name}`} onPress={() => download(result)}><ArrowDownToLine size={17} /></IconButton></motion.div>) : <div className="results-empty"><div className="empty-orb"><FileText size={34} /></div><h2>暂无字幕结果</h2><p>完成一次演示任务后，可在这里预览和导出字幕。</p><Button onPress={() => setPage('workspace')}><ArrowLeft size={16} />前往工作台</Button></div>}</section>
          </> : <>
            <div className="workspace-heading"><h1>偏好设置</h1></div>
            <section className="panel preferences"><h2>界面与交互</h2>{[
              { name: '界面动画', text: reduceSystem ? '系统已开启减少动态效果，将优先遵循系统设置。' : '页面、标签和面板使用连续的过渡效果。', value: showMotion, set: setShowMotion },
              { name: '紧凑文件列表', text: '缩小文件行间距，展示更多素材。', value: compact, set: setCompact },
              { name: '开始任务时打开日志页', text: '开始处理后自动切换到运行日志。', value: autoLogs, set: setAutoLogs },
            ].map(item => <div className="preference-row" key={item.name}><div><strong>{item.name}</strong><p>{item.text}</p></div><Switch isSelected={item.value} onChange={item.set} aria-label={item.name}><Switch.Content><Switch.Control><Switch.Thumb /></Switch.Control></Switch.Content></Switch></div>)}<div className="settings-note"><Check size={15} />切换后立即生效，本次会话内保留。</div></section>
            <section className="panel design-cards">{(Object.keys(concepts) as Variant[]).map(key => { const Icon = concepts[key].Icon; return <Button variant="ghost" className={`design-card ${variant === key ? 'chosen' : ''}`} key={key} onPress={() => setDesign(key)}><div className={`mini-layout ${key}`}><i /><i /><i /><i /></div><span><Icon size={16} />{concepts[key].name}{variant === key && <Check size={15} />}</span><small>{concepts[key].label}</small></Button>; })}</section>
          </>}
        </motion.main></AnimatePresence>
      </div>
    </motion.div></AnimatePresence>

    <Modal.Backdrop isOpen={modal !== null || preview !== null} onOpenChange={open => { if (!open) { setModal(null); setPreview(null); } }} variant="blur"><Modal.Container size={modal === 'compare' ? 'lg' : 'md'}><Modal.Dialog><Modal.CloseTrigger><X size={20} /></Modal.CloseTrigger><Modal.Header><Modal.Heading>{preview ? '字幕预览' : modal === 'compare' ? '比较方案' : modal === 'import' ? '添加素材' : modal === 'preset' ? '保存转录方案' : '使用指南'}</Modal.Heading></Modal.Header><Modal.Body>
      {modal === 'compare' && <><p className="modal-description">相同的功能，三种不同的节奏。切换方案后，当前任务和配置会保留。</p><div className="comparison-grid">{(Object.keys(concepts) as Variant[]).map((key, i) => <Button variant="ghost" key={key} className={`comparison-card ${variant === key ? 'chosen' : ''}`} onPress={() => { setDesign(key); setModal(null); }}><div className={`mini-layout ${key}`}><i /><i /><i /><i /></div><small>CONCEPT 0{i + 1}</small><strong>{concepts[key].name} <span>{concepts[key].en}</span></strong><p>{concepts[key].note}</p><span className="concept-cta">体验这一版<ArrowRight size={16} /></span></Button>)}</div></>}
      {modal === 'import' && <><p className="modal-description">原型仅读取文件名与大小，使用模拟任务。</p>{importError && <p className="import-error" role="alert">{importError}</p>}<Button className="import-option" variant="secondary" onPress={() => fileInput.current?.click()}><FolderOpen trigger="parent" size={25} /><span><strong>选择本机文件</strong><small>{mode === 'translate' ? 'SRT / VTT' : 'MP4 / MKV / MOV / WAV / MP3 等'}</small></span><ChevronRight size={19} /></Button><Button className="import-option" variant="ghost" onPress={addExample}><Sparkles size={25} /><span><strong>加入示例素材</strong><small>直接体验文件列表与任务流程</small></span><ChevronRight size={19} /></Button></>}
      {modal === 'preset' && <><p className="modal-description">保存当前识别模型与灵敏度，方便下次选择。</p><TextField value={presetName} onChange={setPresetName}><Label>方案名称</Label><Input maxLength={30} /></TextField><div className="preset-summary"><span>{modelLabels[model]}</span><span>{sensitivity === 'balanced' ? '均衡' : sensitivity === 'aggressive' ? '灵敏' : '保守'}</span></div></>}
      {modal === 'help' && <div className="help-steps">{[[Upload, '加入素材', '使用已有示例，或选择你自己的音视频文件。'], [SlidersHorizontal, '选择方案', '切换识别模型、双遍融合或字幕翻译，展开详细参数。'], [Play, '体验运行', '点击开始处理，约 11 秒完成一次模拟任务，可暂停或取消。'], [FileCheck2, '查看成果', '在字幕成果页预览和导出示例 SRT。']] .map(([Icon, title, text], i) => { const StepIcon = Icon as AppIcon; return <div key={i}><span><StepIcon size={19} /></span><div><strong>{String(title)}</strong><p>{String(text)}</p></div></div>; })}</div>}
      {preview && <><p className="modal-description">{preview.name} · 以下为合成示例内容</p><div className="subtitle-preview">{subtitleLines.map(([time, line], i) => <div key={time}><span>{String(i + 1).padStart(2, '0')}</span><div><small>{time}</small><p>{line}</p></div></div>)}</div></>}
    </Modal.Body><Modal.Footer>{modal === 'preset' ? <><Button variant="ghost" onPress={() => setModal(null)}>取消</Button><Button isDisabled={!presetName.trim()} onPress={() => { const id = `saved-${Date.now()}`; setPresets(items => [...items, { id, label: presetName.trim(), model, sensitivity }]); setPreset(id); setModal(null); notify('方案已保存到本次会话'); }}><Save trigger="parent" size={16} />保存方案</Button></> : preview ? <Button onPress={() => download(preview)}><ArrowDownToLine size={16} />导出示例 SRT</Button> : <Button variant="secondary" onPress={() => setModal(null)}>返回工作空间</Button>}</Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop>
    <input ref={fileInput} type="file" hidden multiple accept={mode === 'translate' ? '.srt,.vtt' : '.mp4,.mkv,.mov,.webm,.avi,.wav,.mp3,.flac,.m4a,.ogg'} onChange={event => { if (event.target.files) importFiles(event.target.files); event.target.value = ''; }} />
    <div className="toast-region" role="status" aria-live="polite"><AnimatePresence>{notice && <motion.div className="toast" key={notice} initial={{ opacity: 0, y: reduced ? 0 : -16, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reduced ? 0 : -8 }} transition={transition}><Check size={17} />{notice}</motion.div>}</AnimatePresence></div>
    <span className="sr-only" role="status" aria-live="polite">{run === 'done' ? '演示任务完成，可前往字幕成果页查看。' : run === 'paused' ? '演示任务已暂停。' : run === 'cancelled' ? '演示任务已取消。' : run === 'error' ? '演示任务失败，请检查错误日志。' : ''}</span>
  </div></LayoutGroup></IconMotionProvider>;
}
