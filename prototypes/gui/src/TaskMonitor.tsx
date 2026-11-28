import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Label, ListBox, Select } from '@heroui/react';
import { motion } from 'motion/react';
import { Activity, Check, ChevronDown, Clock3, FileText, TriangleAlert, XCircle } from './icons';
import { currentTask, fileProgress, formatDuration } from './task-model';
import type { Scenario, TaskEvent, TaskFile, TaskMode, TaskState } from './task-model';

const stateNames: Record<TaskState, string> = { idle: '待开始', running: '处理中', paused: '已暂停', done: '处理完成', cancelled: '任务已取消', error: '处理失败' };

export default function TaskMonitor({ run, progress, files, mode, events, startedAt, scenario, onScenarioChange, actions, onOpenLogs, reduced, logPage = false }: {
  run: TaskState; progress: number; files: TaskFile[]; mode: TaskMode; events: TaskEvent[]; startedAt: number;
  scenario: Scenario; onScenarioChange: (value: Scenario) => void; actions: ReactNode; onOpenLogs: (issues?: boolean) => void; reduced: boolean; logPage?: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  const busy = run === 'running' || run === 'paused';
  const task = currentTask(progress, files, mode);
  const warnings = events.filter(event => event.level === 'warning');
  const errors = events.filter(event => event.level === 'error');
  const latest = events.at(-1);
  const waiting = scenario === 'waiting' && busy;
  const unknownProgress = scenario === 'waiting' && run !== 'idle' && run !== 'done';
  const elapsed = startedAt ? formatDuration((busy ? now : latest?.time ?? now) - startedAt) : '00:00';
  const sinceEvent = latest ? formatDuration(now - latest.time) : '—';
  const completedCount = run === 'done' ? files.length : files.filter((_, index) => fileProgress(progress, index, files.length) === 100).length;
  useEffect(() => {
    setNow(Date.now());
    if (!startedAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt, run]);
  return <section className={`panel task-monitor state-${run} ${logPage ? 'log-task-summary' : ''}`} aria-label="任务状态">
    <div className="monitor-heading"><div className="heading-with-icon"><Activity size={18} /><h2>{stateNames[run]}</h2><span className="demo-tag">模拟执行</span></div>
      <Select className="scenario-select" aria-label="演示场景" value={scenario} onChange={value => onScenarioChange(String(value) as Scenario)} isDisabled={busy}>
        <Select.Trigger><Select.Value /><Select.Indicator><ChevronDown size={16} /></Select.Indicator></Select.Trigger><Select.Popover><ListBox>{[
          ['normal', '正常流程'], ['warning', '警告与恢复'], ['failure', '执行失败'], ['waiting', '等待状态'],
        ].map(([id, text]) => <ListBox.Item id={id} key={id} textValue={text}><Label>{text}</Label><ListBox.ItemIndicator><Check size={16} /></ListBox.ItemIndicator></ListBox.Item>)}</ListBox></Select.Popover>
      </Select>
    </div>
    <div className="monitor-body">
      <div className="task-overview"><div className="task-current"><FileText size={20} /><div><strong>{run === 'idle' ? `${files.length} 个文件待处理` : run === 'done' ? `${completedCount} 个文件已完成` : task.file?.name ?? '等待素材'}</strong><span>{run === 'idle' ? '选择方案后开始处理' : waiting ? '等待模型状态更新' : run === 'done' ? '字幕已生成，可在成果页预览' : run === 'error' ? '当前文件未完成' : run === 'cancelled' ? '已保留本次日志' : `${task.stages[task.stageIndex]} · 文件 ${task.index + 1} / ${files.length}`}</span></div></div><div className="run-actions">{actions}</div></div>
      <div className="monitor-metrics"><div><span>总体进度</span><strong>{unknownProgress ? '暂无数据' : `${progress}%`}</strong></div><div><span>已完成</span><strong>{completedCount}<small> / {files.length} 文件</small></strong></div><div><span><Clock3 size={12} />已用时间</span><strong>{elapsed}</strong></div><div><span>最近消息</span><strong>{latest ? `${sinceEvent} 前` : '—'}</strong></div></div>
      <div className={`monitor-progress ${waiting && run === 'running' ? 'indeterminate' : ''}`} role="progressbar" aria-label="演示任务进度" aria-valuenow={unknownProgress ? undefined : progress} aria-valuemin={0} aria-valuemax={100} aria-valuetext={unknownProgress ? '进度未知' : `${progress}%`}><motion.div animate={{ width: waiting ? '20%' : `${progress}%` }} transition={{ duration: reduced ? 0 : .22, ease: 'linear' }} /></div>
      <ol className="task-stages" aria-label="当前文件处理阶段">{task.stages.map((name, index) => {
        const done = run === 'done' || (run !== 'idle' && !unknownProgress && index < task.stageIndex);
        const active = busy && !waiting && index === task.stageIndex;
        return <li key={name} className={done ? 'complete' : active ? 'active' : ''} aria-current={active ? 'step' : undefined}><span>{done ? <Check size={13} /> : index + 1}</span>{name}</li>;
      })}</ol>
      {waiting && <div className="monitor-message" role="status"><Clock3 size={17} /><div><strong>尚未收到进度事件</strong><p>最近消息距今 {sinceEvent}。{run === 'paused' ? '演示已暂停。' : '任务仍在运行，可以查看日志或取消。'}</p></div></div>}
      {(warnings.length > 0 || errors.length > 0) && <div className={`monitor-message ${errors.length ? 'error' : 'warning'}`} role={errors.length ? 'alert' : 'status'}>{errors.length ? <XCircle size={17} /> : <TriangleAlert size={17} />}<div><strong>{errors.at(-1)?.message ?? warnings.at(-1)?.message}</strong><p>{errors.length ? '检查日志后调整模型；已完成的字幕保留。' : '重试已恢复，记录保留供复查。'}</p></div><Button variant="ghost" size="sm" onPress={() => onOpenLogs(true)}>查看问题</Button></div>}
      {!logPage && run !== 'idle' && <div className="file-progress-list">{files.map((file, index) => {
        const value = fileProgress(progress, index, files.length);
        const active = task.index === index;
        const text = run === 'done' || value === 100 ? '完成' : active && run === 'error' ? '失败' : active && run === 'cancelled' ? '已取消' : active && run === 'paused' ? '已暂停' : active && waiting ? '等待更新' : active && busy ? `${value}%` : '等待';
        return <div key={file.id} className="file-progress-item"><span className="file-progress-name">{file.name}</span><div className="file-mini-track"><span style={{ width: `${waiting ? 0 : value}%` }} /></div><span className={text === '失败' ? 'error-text' : ''}>{text}</span></div>;
      })}</div>}
    </div>

  </section>;
}
