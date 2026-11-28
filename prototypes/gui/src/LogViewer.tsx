import { useI18n } from './i18n';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button, Input, Label, ListBox, Select, Switch, TextField } from '@heroui/react';
import { ArrowDown, ArrowDownToLine, Check, ChevronDown, ChevronRight, Copy, Info, Search, TriangleAlert, XCircle } from './icons';
import type { LogLevel, TaskEvent, TaskFile } from './task-model';

export type LogViewState = {
  level: 'all' | 'issues' | LogLevel;
  file: string;
  query: string;
  follow: boolean;
  expanded: string | null;
  scrollTop: number;
  seenCount: number;
};
export const initialLogView: LogViewState = { level: 'all', file: 'all', query: '', follow: true, expanded: null, scrollTop: 0, seenCount: 0 };
const levelNames = { info: '信息', warning: '警告', error: '错误' };
const levelIcons = { info: Info, warning: TriangleAlert, error: XCircle };

export default function LogViewer({ events, files, view, onChange, notify, onExport }: {
  events: TaskEvent[]; files: TaskFile[]; view: LogViewState;
  onChange: (update: Partial<LogViewState>) => void; notify: (text: string) => void;
  onExport?: (text: string) => Promise<void>;
}) {
  const t = useI18n();
  const viewport = useRef<HTMLDivElement>(null);
  const filtered = events.filter(event =>
    (view.level === 'all' || (view.level === 'issues' ? event.level !== 'info' : event.level === view.level)) &&
    (view.file === 'all' || event.fileId === view.file) &&
    `${event.message} ${event.stage} ${event.detail ?? ''} ${files.find(file => file.id === event.fileId)?.name ?? ''}`.toLocaleLowerCase().includes(view.query.toLocaleLowerCase())
  );
  const latestSequence = events.at(-1)?.sequence ?? events.length;
  const unread = Math.max(0, latestSequence - view.seenCount);
  const fileName = (event: TaskEvent) => files.find(file => file.id === event.fileId)?.name ?? t('整个任务');
  const clock = (time: number) => new Date(time).toLocaleTimeString('zh-CN', { hour12: false });

  // 返回日志页时恢复阅读位置；筛选和展开项由上层保留。
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = view.follow ? viewport.current.scrollHeight : view.scrollTop;
  }, []);
  useEffect(() => {
    if (view.follow && viewport.current) {
      viewport.current.scrollTop = viewport.current.scrollHeight;
      if (view.seenCount !== latestSequence) onChange({ seenCount: latestSequence });
    }
  }, [latestSequence, view.follow, view.level, view.file, view.query]);
  useEffect(() => {
    const element = viewport.current;
    if (!view.follow || !element) return;
    const resize = new ResizeObserver(() => { element.scrollTop = element.scrollHeight; });
    resize.observe(element);
    const table = element.querySelector('table');
    if (table) resize.observe(table);
    return () => resize.disconnect();
  }, [view.follow]);

  function filter(update: Partial<LogViewState>) {
    onChange({ ...update, scrollTop: 0 });
    if (viewport.current) viewport.current.scrollTop = 0;
  }
  function eventText() {
    return filtered.map(event => `${clock(event.time)} [${t(levelNames[event.level])}] ${fileName(event)} | ${event.stage} | ${event.message}${event.repeats ? ` ×${event.repeats}` : ''}${event.detail ? `\n  ${event.detail}` : ''}`).join('\n');
  }
  async function exportLogs() {
    if (onExport) { await onExport(eventText()); return; }
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([eventText()], { type: 'text/plain;charset=utf-8' }));
    link.href = url; link.download = 'whisperjav-demo-log.txt'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`已导出 ${filtered.length} 条日志`);
  }
  function scrollLatest() {
    onChange({ follow: true, seenCount: latestSequence });
    if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }

  return <section className="panel log-panel" aria-label={t('运行日志记录')}>
    <div className="log-toolbar">
      <div className="log-levels" role="group" aria-label={t('日志级别')}>{([
        ['all', '全部'], ['info', '信息'], ['warning', '警告'], ['error', '错误'],
      ] as const).map(([id, text]) => <Button variant="ghost" size="sm" key={id} aria-pressed={view.level === id} className={view.level === id ? 'selected' : ''} onPress={() => filter({ level: id })}>{t(text)}<span>{id === 'all' ? events.length : events.filter(event => event.level === id).length}</span></Button>)}</div>
      {view.level === 'issues' && <span className="issue-filter">{t('警告与错误')}<Button variant="ghost" size="sm" onPress={() => filter({ level: 'all' })}>{t('清除')}</Button></span>}
      <TextField aria-label={t('搜索日志')} value={view.query} onChange={query => filter({ query })} className="log-search"><Search size={16} /><Input placeholder={t('搜索消息、文件或阶段')} /></TextField>
      <Select className="log-file-filter" aria-label={t('日志文件')} value={view.file} onChange={value => filter({ file: String(value) })}><Select.Trigger><Select.Value /><Select.Indicator><ChevronDown size={16} /></Select.Indicator></Select.Trigger><Select.Popover><ListBox><ListBox.Item id="all" textValue={t('所有文件')}><Label>{t('所有文件')}</Label><ListBox.ItemIndicator><Check size={16} /></ListBox.ItemIndicator></ListBox.Item>{files.map(file => <ListBox.Item id={file.id} key={file.id} textValue={file.name}><Label>{file.name}</Label><ListBox.ItemIndicator><Check size={16} /></ListBox.ItemIndicator></ListBox.Item>)}</ListBox></Select.Popover></Select>
    </div>
    <div className="log-view-meta"><span>{t(`显示 ${filtered.length} / ${events.length} 条记录`)}</span><Switch isSelected={view.follow} onChange={follow => follow ? scrollLatest() : onChange({ follow: false, seenCount: latestSequence })} aria-label={t('跟随最新日志')}><Switch.Content><Switch.Control><Switch.Thumb /></Switch.Control><Label>{t('跟随最新')}</Label></Switch.Content></Switch><Button size="sm" variant="ghost" isDisabled={!filtered.length} onPress={async () => { try { await navigator.clipboard.writeText(eventText()); notify('已复制当前筛选日志'); } catch { notify('复制不可用，请使用导出'); } }}><Copy trigger="parent" size={16} />{t('复制')}</Button><Button size="sm" variant="ghost" isDisabled={!filtered.length} onPress={exportLogs}><ArrowDownToLine trigger="parent" size={16} />{t('导出')}</Button></div>
    <div ref={viewport} className="structured-logs" tabIndex={0} role="region" aria-label={t('日志记录')} onScroll={event => {
      const el = event.currentTarget;
      const away = el.scrollHeight - el.scrollTop - el.clientHeight > 36;
      onChange({ scrollTop: el.scrollTop, ...(view.follow && away ? { follow: false, seenCount: latestSequence } : {}) });
    }}>
      <table className="log-table"><caption className="sr-only">{t('按时间排列的任务日志，点击消息展开详情')}</caption><thead><tr><th scope="col">{t('时间')}</th><th scope="col">{t('级别')}</th><th scope="col">{t('文件 / 阶段')}</th><th scope="col">{t('消息')}</th></tr></thead>
        <tbody>{filtered.map(event => { const Icon = levelIcons[event.level]; const expanded = view.expanded === event.id; return <LogRow key={event.id} event={event} expanded={expanded} clock={clock(event.time)} file={fileName(event)} icon={<Icon size={15} />} onToggle={() => onChange({ expanded: expanded ? null : event.id })} />; })}</tbody>
      </table>
      {!filtered.length && <div className="log-empty"><Info size={26} /><strong>{t(events.length ? '没有匹配的日志' : '任务开始后显示日志')}</strong>{events.length > 0 && <Button size="sm" variant="secondary" onPress={() => filter({ level: 'all', file: 'all', query: '' })}>{t('清除筛选')}</Button>}</div>}
    </div>
    <div className="log-follow-bar"><span>{view.follow ? t('正在跟随最新记录') : `${t('正在查看历史记录')}${unread > 0 ? ` · ${unread} ${t('条新消息')}` : ''}`}</span>{!view.follow && <Button variant="secondary" size="sm" onPress={scrollLatest}><ArrowDown size={15} />{t('回到最新')}</Button>}</div>
  </section>;
}

function LogRow({ event, expanded, clock, file, icon, onToggle }: {
  event: TaskEvent; expanded: boolean; clock: string; file: string; icon: ReactNode; onToggle: () => void;
}) {
  const t = useI18n();
  return <><tr className={`log-entry level-${event.level}`}>
    <td data-column={t('时间')}><time dateTime={new Date(event.time).toISOString()}>{clock}</time></td>
    <td data-column={t('级别')}><span className="log-severity">{icon}{t(levelNames[event.level])}</span></td>
    <td className="log-context" data-column={t('文件 / 阶段')}><span>{file}</span><small>{t(event.stage)}</small></td>
    <td className="log-message" data-column={t('消息')}><Button variant="ghost" className="log-entry-main" aria-label={`${t(levelNames[event.level])}：${event.message}`} aria-expanded={expanded} aria-controls={`detail-${event.id}`} onPress={onToggle}><span>{event.message}</span>{event.repeats && <span className="repeat-count">×{event.repeats}</span>}<ChevronRight className={expanded ? 'expanded' : ''} size={16} /></Button></td>
  </tr>{expanded && <tr className="log-detail-row" id={`detail-${event.id}`}><td colSpan={4}><div className="log-detail"><strong>{t('详情')}</strong><p>{event.detail ?? t('无额外详情')}</p></div></td></tr>}</>;
}
