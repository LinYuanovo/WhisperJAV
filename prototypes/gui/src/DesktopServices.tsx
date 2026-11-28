import { useState } from 'react';
import { Button, Modal } from '@heroui/react';
import { Choice, Field, Tick } from './DesktopControls';
import { desktop } from './desktop';
import type { Catalog, Fields } from './desktop';
import { useI18n } from './i18n';
import { X } from './icons';

export function TranslationFields({ value, set, catalog, disabled, advanced = false, integrated = false }: { value: Fields; set: (key: string, value: string | number | boolean) => void; catalog: Catalog; disabled: boolean; advanced?: boolean; integrated?: boolean }) {
  const t = useI18n();
  const [models, setModels] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  return <div className="translation-fields">
    <Choice label="翻译服务" value={value.provider} options={catalog.providers.providers.map(p => ({ id: p.id, label: p.name }))} disabled={disabled} onChange={provider => { set('provider', provider); set('model', catalog.providers.providers.find(p => p.id === provider)?.model || ''); setModels([]); setMessage(''); }} />
    <Field label="翻译模型" value={value.model} onChange={model => set('model', model)} disabled={disabled} />
    {models.length > 0 && <Choice label="可用模型" value={value.model} options={models.map(id => ({ id, label: id }))} disabled={disabled} onChange={model => set('model', model)} />}
    {!integrated && <Choice label="原文语言" value={value.source_language} options={catalog.options.translatorSourceLang} disabled={disabled} onChange={v => set('source_language', v)} />}
    <Choice label="目标语言" value={value.target_language} options={catalog.options.translatorTargetLang} disabled={disabled} onChange={v => set('target_language', v)} />
    <Choice label="翻译语气" value={value.tone} options={catalog.options.translatorTone} disabled={disabled} onChange={v => set('tone', v)} />
    <div className="translation-connection control-action-row"><Field label="API Key（留空使用已有配置）" type="password" value={value.api_key} disabled={disabled} onChange={v => set('api_key', v)} />
    <Button variant="secondary" isDisabled={disabled || loading || !value.provider} onPress={async () => { setLoading(true); try { const data = await desktop<{ message?: string; models?: string[] }>('test_desktop_provider', value.provider, value.api_key || null, value.endpoint || null, value.ollama_url || null); setModels(data.models || []); setMessage(data.message || t('连接成功')); } catch (error) { setMessage(String(error)); } finally { setLoading(false); } }}>{t('检查连接')}</Button></div>{message && <p className="quiet" role="status">{t(message)}</p>}
    {advanced && <>
      {([['endpoint', '自定义端点'], ['movie_title', '作品标题'], ['names', '人物名称'], ['movie_plot', '情节背景']] as const).map(([key, label]) => <Field key={key} label={label} multiline={key === 'names' || key === 'movie_plot'} value={value[key]} disabled={disabled} onChange={v => set(key, v)} />)}
      {!integrated && ([['scene_threshold', '分场阈值（秒）'], ['max_batch_size', '每批字幕数'], ['max_retries', '最大重试'], ['rate_limit', '每分钟请求上限']] as const).map(([key, label]) => <Field key={key} label={label} type="number" value={value[key]} disabled={disabled} onChange={v => set(key, Number(v))} />)}
      <Tick label="流式响应" value={value.stream} disabled={disabled} onChange={v => set('stream', v)} />
      {integrated && <p className="quiet">{t('批量与采样参数使用已保存的翻译设置。')}</p>}
    </>}
  </div>;
}

export default function DesktopServices({ catalog, value, set, disabled, action, checkEnvironment }: { catalog: Catalog; value: Fields; set: (key: string, value: string | number | boolean) => void; disabled: boolean; action: (fn: () => Promise<void>) => Promise<void>; checkEnvironment: () => void }) {
  const t = useI18n();
  const [server, setServer] = useState<{ installed?: boolean; running?: boolean; base_url?: string } | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [curated, setCurated] = useState<{ model: string; label: string; size: string }[]>([]);
  const [pullName, setPullName] = useState('');
  const [pullConfirm, setPullConfirm] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [rememberKey, setRememberKey] = useState(false);
  const [notice, setNotice] = useState('');
  const [update, setUpdate] = useState<{ current_version: string; latest_version?: string; update_available?: boolean; dev_update_available?: boolean; release_url?: string; release_notes?: string; error?: string; dev_recent_commits?: { sha: string; message: string }[] } | null>(null);
  async function refresh() {
    const detected = await desktop<{ installed: boolean; running: boolean; base_url: string }>('detect_ollama'); setServer(detected);
    const recommended = await desktop<{ models: { model: string; label: string; size: string }[] }>('get_ollama_curated_models'); setCurated(recommended.models);
    if (detected.running) { const response = await desktop<{ models: (string | { name: string })[] }>('list_ollama_models'); setModels(response.models.map(model => typeof model === 'string' ? model : model.name)); }
    else setModels([]);
  }
  return <>
    <section className="panel preferences"><h2>{t('服务与模型')}</h2><div className="service-grid"><TranslationFields catalog={catalog} value={value} set={set} disabled={disabled} advanced />
    <div className="service-column"><Field label="Ollama URL" value={value.ollama_url} disabled={disabled} onChange={v => set('ollama_url', v)} /><Field label="温度" type="number" value={value.temperature} disabled={disabled} onChange={v => set('temperature', Number(v))} /><Field label="Top P" type="number" value={value.top_p} disabled={disabled} onChange={v => set('top_p', Number(v))} /><Tick label="同时保存密钥" value={rememberKey} onChange={setRememberKey} disabled={disabled} /><Button isDisabled={disabled} onPress={() => action(async () => { await desktop('save_translation_settings', { provider: value.provider, targetLang: value.target_language, tone: value.tone, movieTitle: value.movie_title, actress: value.names, plot: value.movie_plot, customEndpoint: value.endpoint, ollamaUrl: value.ollama_url, sceneThreshold: value.scene_threshold, maxBatchSize: value.max_batch_size, temperature: value.temperature, topP: value.top_p, ...(rememberKey ? { apiKey: value.api_key } : {}) }); setNotice(t('设置已保存')); })}>{t('保存翻译设置')}</Button>
    <div className="service-actions"><Button variant="secondary" isDisabled={disabled} onPress={() => action(refresh)}>{t('检查服务')}</Button><Button variant="secondary" isDisabled={disabled || !server?.installed || server.running} onPress={() => action(async () => { await desktop('start_ollama_server'); await refresh(); })}>{t('启动服务')}</Button></div>
    {server && <p className="quiet">Ollama · {server.running ? t('运行中') : server.installed ? t('未启动') : t('未安装')} · {server.base_url}</p>}
    <Choice label="已安装模型" value={value.model} options={models.map(id => ({ id, label: id }))} disabled={disabled || !models.length} onChange={v => set('model', v)} />
    <Button variant="secondary" isDisabled={disabled} onPress={() => action(async () => { const result = await desktop<{ model: string; note: string }>('recommend_ollama_model'); setPullName(result.model); setNotice(result.note); })}>{t('推荐模型')}</Button>
    {!!curated.length && <Choice label="推荐列表" value={pullName} options={curated.map(item => ({ id: item.model, label: `${item.label} · ${item.size}` }))} disabled={disabled} onChange={setPullName} />}
    <Field label="模型名称" value={pullName} disabled={disabled} onChange={setPullName} /><Button variant="secondary" isDisabled={disabled || !pullName.trim() || !server?.running} onPress={() => setPullConfirm(true)}>{t(pulling ? '下载中…' : '下载模型')}</Button>
    {notice && <p role="status" className="quiet">{t(notice)}</p>}</div></div></section>
    <section className="panel preferences"><h2>{t('关于与更新')} · {catalog.version.version}</h2><div className="service-actions"><Button variant="secondary" isDisabled={disabled} onPress={() => action(async () => { const result = await desktop<NonNullable<typeof update>>('check_for_updates', true); setUpdate(result); })}>{t('检查更新')}</Button><Button variant="secondary" isDisabled={disabled} onPress={checkEnvironment}>{t('环境检查')}</Button><Button variant="secondary" onPress={() => action(async () => { await desktop('open_guide', 'qwen_guide'); })}>{t('使用指南')}</Button></div>
      {update && <div className="update-details"><strong>{update.error ? update.error : update.update_available ? `${t('可用版本')} ${update.latest_version}` : update.dev_update_available ? t('开发版本有更新') : t('已是最新版本')}</strong><p>{update.release_notes}</p>{update.dev_recent_commits?.map(commit => <p key={commit.sha}>{commit.sha} · {commit.message}</p>)}<div className="service-actions"><Button variant="secondary" onPress={() => action(async () => { await desktop('open_url', update.release_url || 'https://github.com/meizhong986/WhisperJAV/releases'); })}>{t('打开发布页面')}</Button>{update.update_available && <Button variant="ghost" onPress={() => action(async () => { await desktop('dismiss_update_notification', update.latest_version); setUpdate(null); })}>{t('忽略此版本')}</Button>}</div></div>}
    </section>
    <Modal.Backdrop isOpen={pullConfirm} onOpenChange={setPullConfirm}><Modal.Container><Modal.Dialog><Modal.CloseTrigger><X /></Modal.CloseTrigger><Modal.Header><Modal.Heading>{t('下载模型')}</Modal.Heading></Modal.Header><Modal.Body><p>{pullName}</p><p className="quiet">{curated.find(item => item.model === pullName)?.size}</p></Modal.Body><Modal.Footer><Button variant="secondary" onPress={() => setPullConfirm(false)}>{t('取消')}</Button><Button onPress={() => { setPullConfirm(false); setPulling(true); void action(async () => { try { await desktop('pull_ollama_model', pullName.trim()); await refresh(); set('model', pullName.trim()); setNotice(t('下载完成')); } finally { setPulling(false); } }); }}>{t('下载模型')}</Button></Modal.Footer></Modal.Dialog></Modal.Container></Modal.Backdrop>
  </>;
}
