import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from '@heroui/react';
import { Choice, Field, Tick } from './DesktopControls';
import { desktop } from './desktop';
import type { Catalog, Pass } from './desktop';
import { useI18n } from './i18n';
import { X } from './icons';
import { parseTemperature } from './parameter-values';

type Description = { type: string; label: string; default: unknown; description?: string; original_type?: string; min?: number; max?: number; step?: number; nullable?: boolean; options?: (string | number | { value: string | number; label: string; backend?: string })[] };
type Schema = { groups: Record<string, Record<string, Description>>; defaults: Record<string, unknown> };
const legacyModels: Record<string, string[]> = { balanced: ['large-v2', 'large-v3', 'TransWithAI/whisper-ja-1.5B-ct2'], fast: ['large-v2', 'large-v3'], faster: ['large-v2', 'large-v3'], fidelity: ['large-v2', 'large-v3', 'turbo'] };
const groupNames: Record<string, string> = { model: '模型', quality: '识别质量', audio: '音频分段', generation: '生成', alignment: '对齐与时间轴', output: '输出', context: '上下文', segmenter: '语音分段', scene: '场景检测', chunking: '分块' };

export function defaultPass(catalog: Catalog, pipeline: string): Pass {
  const defaults = catalog.defaults[pipeline];
  return { pipeline, sensitivity: defaults?.sensitivity || 'balanced', model: defaults?.model || catalog.models[pipeline]?.[0]?.id || 'large-v2',
    sceneDetector: pipeline === 'transformers' ? 'none' : 'semantic', speechSegmenter: defaults?.segmenter || (pipeline === 'fidelity' ? 'firered-vad' : pipeline === 'qwen' || pipeline === 'anime-whisper' ? 'whisperseg' : 'silero'),
    speechEnhancer: 'none', enhanceForVad: true, vadVersion: '4.0', framer: 'vad-grouped', dspEffects: ['loudnorm'], customized: false, params: {} };
}

export default function PassEditor({ title, value, onChange, catalog, disabled, standalone = false }: { title: string; value: Pass; onChange: (value: Pass) => void; catalog: Catalog; disabled: boolean; standalone?: boolean }) {
  const t = useI18n();
  const [editor, setEditor] = useState(false);
  const [schema, setSchema] = useState<Schema | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [group, setGroup] = useState('');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [changeConfirm, setChangeConfirm] = useState<Pass | null>(null);
  const [pending, setPending] = useState(false);
  const [presets, setPresets] = useState<{ name: string; pipeline?: string }[]>([]);
  const [preset, setPreset] = useState('');
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<'delete' | 'overwrite' | null>(null);
  const [status, setStatus] = useState<string[]>([]);
  const [backendStatus, setBackendStatus] = useState<{ segmenter: Record<string, string>; enhancer: Record<string, string> }>({ segmenter: {}, enhancer: {} });
  const epoch = useRef(0);
  const pipeline = value.pipeline;
  const crisp = pipeline.endsWith('-crispasr');
  const chronos = ['qwen', 'anime-whisper', 'cohere'].includes(pipeline);
  const models = catalog.models[pipeline] ?? (legacyModels[pipeline] || []).map(id => ({ id, label: id }));
  const backendOptions = (kind: 'segmenter' | 'enhancer') => catalog.options[`pass1-${kind}`].map(item => ({ ...item, disabled: !!backendStatus[kind][item.id] }));
  const set = (update: Partial<Pass>) => onChange({ ...value, ...update });
  function chooseParameter(key: string, text: string, description: Description) {
    setDraft(previous => ({ ...previous, [key]: typeof description.default === 'number' ? Number(text) : text,
      ...(key === 'aligner_backend' ? text === 'none' ? { timestamp_mode: 'vad_only', stepdown: false } : { aligner_id: text === 'qwen3' ? 'Qwen/Qwen3-ForcedAligner-0.6B' : 'wav2vec2-ja' } : {}) }));
  }
  const replace = (next: Pass) => { if (value.customized) setChangeConfirm(next); else onChange(next); };
  async function request(fn: () => Promise<void>) { setPending(true); setError(''); try { await fn(); } catch (reason) { setError(String(reason)); } finally { setPending(false); } }
  async function refreshPresets() { const response = await desktop<{ presets: { name: string }[] }>('list_presets'); setPresets(response.presets); }
  useEffect(() => { let active = true; desktop<{ presets: { name: string }[] }>('list_presets').then(data => { if (active) setPresets(data.presets); }).catch(reason => { if (active) setError(String(reason)); }); return () => { active = false; epoch.current++; }; }, []);
  async function openEditor() {
    setEditor(true); setSchema(null); setError(''); setValidationErrors({}); setFilter(''); setConfirm(null);
    const token = ++epoch.current;
    try { const result = await desktop<Schema>('get_desktop_pass_schema', value); if (token !== epoch.current) return; setSchema(result); setDraft({ ...(value.params || {}) }); setGroup(Object.keys(result.groups)[0] || ''); }
    catch (reason) { if (token === epoch.current) setError(String(reason)); }
  }
  function commit() {
    // A partial override preserves authoritative defaults for untouched fields.
    const params = { ...draft };
    if (params.aligner_backend === 'none') { params.timestamp_mode = 'vad_only'; params.stepdown = false; }
    const model = typeof params.model_id === 'string' ? params.model_id : typeof params.model_name === 'string' ? params.model_name : value.model;
    onChange({ ...value, model, params, customized: Object.keys(params).length > 0, presetName: '', framer: typeof params.framer === 'string' ? params.framer : value.framer, sceneDetector: pipeline === 'transformers' && typeof params.scene === 'string' ? params.scene : value.sceneDetector });
    setEditor(false);
  }
  function updateParameter(key: string, text: string, description: Description) {
    const invalid = (message: string) => setValidationErrors(previous => ({ ...previous, [key]: message }));
    const numeric = ['slider', 'number', 'spinner'].includes(description.type) || ['int', 'float'].includes(description.original_type || '');
    let parsed: unknown = text;
    if (description.type === 'json' || Array.isArray(description.default)) {
      try { parsed = key === 'temperature' ? parseTemperature(text) : JSON.parse(text); }
      catch (reason) { invalid(key === 'temperature' ? String(reason) : `${description.label}: JSON`); return; }
    } else if (numeric) {
      if (!text.trim() && description.default === null) parsed = null;
      else { const number = Number(text); if (!text.trim() || !Number.isFinite(number) || (description.min != null && number < description.min) || (description.max != null && number > description.max)) { invalid(`${description.label}: ${description.min ?? '−∞'} … ${description.max ?? '∞'}`); return; } parsed = description.original_type === 'int' ? Math.round(number) : number; }
    }
    setValidationErrors(previous => { const next = { ...previous }; delete next[key]; return next; }); setDraft(previous => ({ ...previous, [key]: parsed }));
  }
  const fields = filter ? Object.fromEntries(Object.values(schema?.groups || {}).flatMap(values => Object.entries(values)).filter(([key, desc]) => `${key} ${desc.label}`.toLowerCase().includes(filter.toLowerCase()))) : schema?.groups[group] || {};
  async function savePreset() { await desktop('save_preset', name.trim(), { ...value, model: draft.model_id || draft.model_name || value.model, framer: draft.framer || value.framer, params: draft, customized: Object.keys(draft).length > 0 }); await refreshPresets(); setPreset(name.trim()); setConfirm(null); }
  async function loadPreset() {
    const response = await desktop<{ preset: Pass & { schemaVersion?: string } }>('load_preset', preset);
    const loaded = response.preset;
    if ((standalone && loaded.pipeline !== 'transformers') || !catalog.options['pass1-pipeline'].some(item => item.id === loaded.pipeline)) throw new Error(`Unknown pipeline: ${loaded.pipeline}`);
    const offeredModels = catalog.models[loaded.pipeline] ?? (legacyModels[loaded.pipeline] || []).map(id => ({ id }));
    if (loaded.model && !offeredModels.some(item => item.id === loaded.model)) throw new Error(`Preset model is unavailable: ${loaded.model}`);
    if (loaded.speechEnhancer && !catalog.options['pass1-enhancer'].some(item => item.id === loaded.speechEnhancer)) throw new Error(`Preset enhancer is unavailable: ${loaded.speechEnhancer}`);
    if (loaded.sceneDetector && !catalog.options['pass1-scene'].some(item => item.id === loaded.sceneDetector)) throw new Error(`Preset scene detector is unavailable: ${loaded.sceneDetector}`);
    onChange({ ...defaultPass(catalog, loaded.pipeline), ...loaded, enhanceForVad: loaded.schemaVersion === '1.0.0' ? true : loaded.enhanceForVad ?? true, presetName: preset });
    setEditor(false);
  }
  return <div className="live-pass"><div className="pass-heading"><h3>{t(title)}</h3><Button variant="secondary" isDisabled={disabled || pending} onPress={openEditor}>{t('参数设置')}{pipeline !== 'xxl' && ` · ${t(value.customized ? '自定义参数' : '默认参数')}`}</Button></div>
    <div className="pass-fields">
    {!standalone && <Choice label="流程" value={pipeline} options={catalog.options['pass1-pipeline']} disabled={disabled || pending} onChange={pipeline => { setStatus([]); replace({ ...defaultPass(catalog, pipeline), xxlExe: value.xxlExe, xxlArgs: value.xxlArgs }); }} />}
    <Choice label="模型" value={value.model} options={models} disabled={disabled || pending} onChange={model => set({ model, params: { ...value.params, ...(value.customized ? { [chronos || pipeline === 'transformers' ? 'model_id' : 'model_name']: model } : {}) } })} />
    {!['transformers', 'xxl'].includes(pipeline) && <Choice label="灵敏度" value={value.sensitivity} options={catalog.options['pass1-sensitivity']} disabled={disabled} onChange={sensitivity => replace({ ...value, sensitivity, params: {}, customized: false, presetName: '' })} />}
    {pipeline !== 'xxl' && !standalone && <>
      <Choice label="场景检测" value={value.sceneDetector} options={catalog.options['pass1-scene']} disabled={disabled} onChange={sceneDetector => replace({ ...value, sceneDetector, params: {}, customized: false, presetName: '' })} />
      {pipeline === 'balanced' ? <Choice label="内置 VAD" value={value.vadVersion || '4.0'} options={['3.1', '4.0', '6.2'].map(id => ({ id, label: `Silero ${id}` }))} disabled={disabled} onChange={vadVersion => set({ vadVersion })} /> : !['transformers', 'fast', 'faster'].includes(pipeline) && <Choice label="语音分段" value={value.speechSegmenter} options={backendOptions('segmenter')} disabled={disabled} onChange={speechSegmenter => replace({ ...value, speechSegmenter, params: {}, customized: false, presetName: '' })} />}
      {!['fast', 'faster'].includes(pipeline) && <Choice label="人声增强" value={value.speechEnhancer} options={backendOptions('enhancer')} disabled={disabled} onChange={speechEnhancer => set({ speechEnhancer })} />}
      {!['balanced', 'transformers', 'fast', 'faster'].includes(pipeline) && <Tick label="仅增强 VAD 输入" value={value.enhanceForVad} disabled={disabled} onChange={enhanceForVad => set({ enhanceForVad })} />}
      {value.speechEnhancer === 'ffmpeg-dsp' && <div className="parameter-checks">{['loudnorm', 'normalize', 'compress', 'denoise', 'highpass', 'lowpass', 'deess', 'amplify'].map(effect => <Tick key={effect} label={effect} value={value.dspEffects?.includes(effect)} disabled={disabled} onChange={selected => set({ dspEffects: selected ? [...(value.dspEffects || []), effect] : (value.dspEffects?.filter(item => item !== effect).length ? value.dspEffects.filter(item => item !== effect) : ['loudnorm']) })} />)}</div>}
      {chronos && <Choice label="音频分帧" value={value.framer || 'vad-grouped'} options={['vad-grouped', 'full-scene', 'srt-source'].map(id => ({ id, label: id }))} disabled={disabled} onChange={framer => set({ framer })} />}
      {crisp && <Choice label="时间戳来源" value={value.wordTimestamps || 'default'} options={[{ id: 'default', label: '模型默认' }, { id: 'model', label: '模型时间戳' }, { id: 'aligner', label: '对齐器时间戳' }]} disabled={disabled} onChange={wordTimestamps => set({ wordTimestamps: wordTimestamps === 'default' ? '' : wordTimestamps })} />}
    </>}
    {pipeline === 'xxl' && <><div className="path-picker control-action-row"><Field label="XXL 程序路径" value={value.xxlExe} disabled={disabled} onChange={xxlExe => set({ xxlExe })} /><Button variant="secondary" isDisabled={disabled || pending} onPress={() => request(async () => { const response = await desktop<{ path: string }>('select_xxl_exe'); set({ xxlExe: response.path }); })}>{t('选择程序')}</Button></div><Field label="XXL 额外参数" value={value.xxlArgs} disabled={disabled} onChange={xxlArgs => set({ xxlArgs })} /></>}
    </div><div className="pass-tools control-action-row">
    <Choice label="选择预设" value={preset} options={[{ id: '', label: '未选择' }, ...presets.filter(item => !standalone || item.pipeline === 'transformers').map(item => ({ id: item.name, label: item.name }))]} onChange={setPreset} disabled={disabled || pending} /><div className="control-row-actions"><Button variant="secondary" isDisabled={disabled || pending || !preset} onPress={() => request(loadPreset)}>{t('加载预设')}</Button>
    {(crisp || chronos) && <Button variant="secondary" isDisabled={disabled || pending} onPress={() => request(async () => { const params = value.params || {}; const response = await desktop<{ lines: string[]; reason?: string }>(crisp ? 'get_crispasr_status' : 'get_chronosjav_crispasr_status', ...(crisp ? [pipeline, value.model, value.wordTimestamps || null] : [params.aligner_backend, params.aligner_id, params.timing_model, params.timestamp_mode])); setStatus([...response.lines, ...(response.reason ? [response.reason] : [])]); })}>{t('检查模型状态')}</Button>}
    {pipeline !== 'xxl' && <Button variant="secondary" isDisabled={disabled || pending} onPress={() => request(async () => { const [segmenter, enhancer] = await Promise.all(['get_speech_segmenter_backends', 'get_speech_enhancer_backends'].map(method => desktop<{ backends: { name: string; available: boolean; install_hint: string }[] }>(method))); const missing = (values: typeof segmenter) => Object.fromEntries(values.backends.filter(item => !item.available).map(item => [item.name, item.install_hint || 'Unavailable'])); setBackendStatus({ segmenter: missing(segmenter), enhancer: missing(enhancer) }); })}>{t('检查组件')}</Button>}
    </div></div>
    {Object.entries({ ...backendStatus.segmenter, ...backendStatus.enhancer }).map(([name, hint]) => <p className="quiet" key={name}>{name} · {hint}</p>)}
    {status.map(line => <p className="quiet" key={line}>{t(line)}</p>)}{error && !editor && <p role="alert" className="error-text">{error}</p>}
    <Modal.Backdrop isOpen={editor} onOpenChange={open => { if (!pending) { setEditor(open); if (!open) epoch.current++; } }}><Modal.Container size="lg"><Modal.Dialog className="parameter-dialog"><Modal.CloseTrigger><X size={20} /></Modal.CloseTrigger><Modal.Header><Modal.Heading>{t(title)} · {t('参数设置')}</Modal.Heading></Modal.Header><Modal.Body>
      {error && <p role="alert" className="error-text">{error}</p>}
      {Object.values(validationErrors).map(message => <p role="alert" className="error-text" key={message}>{message}</p>)}
      {!schema ? <p>{t('请稍候')}</p> : <><Field label="搜索参数" value={filter} onChange={setFilter} /><div className="parameter-tabs" role="group" aria-label="Parameter categories">{Object.keys(schema.groups).map(key => <Button key={key} variant="ghost" aria-pressed={group === key && !filter} onPress={() => { setGroup(key); setFilter(''); }}>{t(groupNames[key] || key)}</Button>)}</div>
        <div className="parameter-grid">{Object.entries(fields).map(([key, desc]) => { const current = key in draft ? draft[key] : desc.default; return <div className="parameter-field" key={key}>
          {desc.type === 'checkbox' || typeof desc.default === 'boolean' ? <Tick label={desc.label} value={current} onChange={value => setDraft(previous => ({ ...previous, [key]: value }))} /> : desc.options ? <Choice label={desc.label} value={current} options={desc.options.filter(item => key !== 'aligner_id' || typeof item !== 'object' || !item.backend || item.backend === (draft.aligner_backend ?? schema.defaults.aligner_backend)).map(item => typeof item === 'object' ? { id: String(item.value), label: item.label } : { id: String(item), label: String(item) })} onChange={text => chooseParameter(key, text, desc)} /> : <ParameterInput key={`${pipeline}-${key}`} description={desc} value={current} onChange={text => updateParameter(key, text, desc)} />}
          {desc.description && <p className="quiet">{t(desc.description)}</p>}{key in draft && <Button size="sm" variant="ghost" onPress={() => { setDraft(previous => { const next = { ...previous }; delete next[key]; return next; }); setValidationErrors(previous => { const next = { ...previous }; delete next[key]; return next; }); }}>{t('恢复默认')}</Button>}
        </div>; })}</div>
        <div className="preset-save control-action-row"><Field label="预设名称" value={name} onChange={setName} /><div className="control-row-actions"><Button variant="secondary" isDisabled={!name.trim() || pending || !!error || Object.keys(validationErrors).length > 0} onPress={() => presets.some(p => p.name === name.trim()) ? setConfirm('overwrite') : request(savePreset)}>{t('保存预设')}</Button><Button variant="secondary" isDisabled={!preset || pending} onPress={() => setConfirm('delete')}>{t('删除预设')}</Button></div></div>
        {confirm && <div className="monitor-message"><span>{confirm === 'delete' ? `${t('删除预设')} ${preset}?` : `${t('覆盖预设')} ${name}?`}</span><Button variant="secondary" onPress={() => setConfirm(null)}>{t('取消')}</Button><Button onPress={() => request(async () => { if (confirm === 'delete') { await desktop('delete_preset', preset); setPreset(''); await refreshPresets(); setConfirm(null); } else await savePreset(); })}>{t('确认')}</Button></div>}
      </>}
    </Modal.Body><Modal.Footer><Button variant="ghost" isDisabled={pending} onPress={() => { setDraft({}); setError(''); setValidationErrors({}); }}>{t('恢复默认')}</Button><Button variant="secondary" onPress={() => setEditor(false)}>{t('取消')}</Button><Button isDisabled={!schema || pending || !!error || Object.keys(validationErrors).length > 0} onPress={commit}>{t('应用参数')}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop>
    <Modal.Backdrop isOpen={!!changeConfirm} onOpenChange={open => { if (!open) setChangeConfirm(null); }}><Modal.Container><Modal.Dialog><Modal.CloseTrigger><X /></Modal.CloseTrigger><Modal.Header><Modal.Heading>{t('切换配置')}</Modal.Heading></Modal.Header><Modal.Body>{t('此操作将重置当前自定义参数。')}</Modal.Body><Modal.Footer><Button variant="secondary" onPress={() => setChangeConfirm(null)}>{t('取消')}</Button><Button onPress={() => { if (changeConfirm) onChange(changeConfirm); setChangeConfirm(null); }}>{t('确认')}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop>
  </div>;
}

function ParameterInput({ description, value, onChange }: { description: Description; value: unknown; onChange: (text: string) => void }) {
  const display = (value: unknown) => value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const [text, setText] = useState(display(value));
  useEffect(() => { setText(display(value)); }, [value]);
  return <Field label={description.label} value={text} multiline={description.type === 'textarea' || description.type === 'json'} onChange={text => { setText(text); onChange(text); }} />;
}
