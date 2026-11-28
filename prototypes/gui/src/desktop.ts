import type { TaskEvent } from './task-model';

export type Fields = Record<string, string | number | boolean>;
export type Option = { id: string; label: string; disabled?: boolean };
export type Pass = { pipeline: string; sensitivity?: string; model?: string; sceneDetector?: string; speechSegmenter?: string; speechEnhancer?: string; enhanceForVad?: boolean; vadVersion?: string; customized?: boolean; params?: Record<string, unknown>; presetName?: string; wordTimestamps?: string; framer?: string; dspEffects?: string[]; xxlExe?: string; xxlArgs?: string; enabled?: boolean };
export type Workspace = { pass1?: Pass; pass2?: Pass; hf?: Pass; motion?: boolean; translateAfter?: boolean };
export type DesktopFile = { id: string; name: string; path: string; directory: boolean; bytes: number };
export type Outcome = { path: string; state: string; detail?: string; output?: string; translated_output?: string; output_available?: boolean; translated_output_available?: boolean; subtitle_count?: number; coverage?: string; coverage_ratio?: number; error?: string; translation?: string; notes?: string[] };
export type Snapshot = { mode: 'transcribe' | 'ensemble' | 'translate'; started_at: number; stopped_at: number; status: { status: string; progress?: number | null; current_file?: string; files_current?: number; files_completed?: number; files_total?: number; pass_number?: number; pass_total?: number; reason?: string; error?: string; exit_code?: number; working_folder_in_use?: string }; results: Outcome[]; events: TaskEvent[]; cursor: number; retained_from: number };
export type Catalog = { workspace?: Workspace; language?: { language: string }; byop?: { xxl_exe_path?: string; xxl_extra_args?: string }; options: Record<string, Option[]>; models: Record<string, Option[]>; defaults: Record<string, { model: string; segmenter: string; sensitivity: string }>; settings: { settings: Fields }; translation: { settings: Fields }; translation_tabs: { state: { srt?: Fields; ensemble?: Fields } }; providers: { providers: { id: string; name: string; model: string }[]; target_languages: string[] }; version: { version?: string } };
type API = Record<string, (...args: unknown[]) => Promise<unknown>>;
declare global { interface Window { pywebview?: { api: API } } }

export function waitForDesktop(): Promise<void> {
  if (typeof window.pywebview?.api.get_desktop_catalog === 'function') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const ready = () => { clearTimeout(timer); window.removeEventListener('pywebviewready', ready); resolve(); };
    const timer = setTimeout(() => { window.removeEventListener('pywebviewready', ready); reject(new Error('尚未连接桌面服务。请通过浮光桌面启动命令打开。')); }, 8000);
    window.addEventListener('pywebviewready', ready);
  });
}
export async function desktop<T = Record<string, unknown>>(method: string, ...args: unknown[]): Promise<T> {
  const fn = window.pywebview?.api[method];
  if (!fn) throw new Error('桌面服务不可用，请重新打开窗口。');
  const result = await fn(...args) as T & { success?: boolean; error?: string; message?: string };
  if (result?.success === false) throw new Error(result.error || result.message || '操作失败');
  return result;
}

export const basicPipelines = ['balanced', 'fast', 'faster', 'fidelity'];
export function commonOptions(settings: Fields, inputs: string[]) {
  return {
    inputs, output_dir: settings.outputToSource ? 'source' : settings.outputDir,
    source_language: settings.sourceLanguage, subs_language: settings.subsLanguage,
    temp_dir: settings.tempDir, keep_temp: settings.keepTemp, skip_existing: settings.skipExisting,
    debug: settings.debugLogging, offline_mode: settings.offlineMode, output_format: settings.outputFormat || 'srt',
    fail_on_empty: settings.failOnEmpty, fail_on_suspect: settings.failOnSuspect,
    subs_sanitization_gate: settings.subsSanitizationGate, asr_telemetry: settings.asrTelemetry,
    model_refresh_audio_minutes: settings.modelRefreshAudioMinutes,
  };
}
export function transcriptionOptions(settings: Fields, inputs: string[]) {
  return { ...commonOptions(settings, inputs), mode: settings.mode, sensitivity: settings.sensitivity,
    model_override: settings.modelOverrideEnabled ? settings.modelOverride : '', async_processing: settings.asyncProcessing };
}
export function ensembleOptions(settings: Fields, inputs: string[]) {
  const pass = (n: number) => ({ enabled: n === 1 || settings.pass2Enabled,
    pipeline: settings[`pass${n}Pipeline`], sensitivity: settings[`pass${n}Sensitivity`],
    sceneDetector: settings[`pass${n}SceneDetector`], speechEnhancer: settings[`pass${n}SpeechEnhancer`],
    enhanceForVad: settings[`pass${n}EnhanceForVad`],
    speechSegmenter: settings[`pass${n}SpeechSegmenter`], model: settings[`pass${n}Model`],
    // Balanced uses its built-in VAD. The version is a distinct backend option.
    ...(settings[`pass${n}Pipeline`] === 'balanced' ? { speechSegmenter: '', vadVersion: settings[`pass${n}VadVersion`] || '' } : {}),
  });
  return { ...commonOptions(settings, inputs), pass1: pass(1), pass2: pass(2), merge_strategy: settings.mergeStrategy, serial_mode: settings.ensembleSerial };
}

export function translationChoices(tab: Fields = {}, saved: Fields = {}) {
  return { provider: tab.provider || saved.provider || '', model: tab.modelOverride || tab.customModel || tab.model || '' };
}
