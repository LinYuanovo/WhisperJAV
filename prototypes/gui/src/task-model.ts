export type TaskMode = 'transcribe' | 'ensemble' | 'translate';
export type TaskState = 'idle' | 'running' | 'paused' | 'done' | 'cancelled' | 'error';
export type Scenario = 'normal' | 'warning' | 'failure' | 'waiting';
export type TaskFile = { id: string; name: string };
export type LogLevel = 'info' | 'warning' | 'error';
export type TaskEvent = {
  id: string;
  sequence?: number;
  time: number;
  level: LogLevel;
  fileId?: string;
  stage: string;
  message: string;
  detail?: string;
  repeats?: number;
};

export const stageLabels: Record<TaskMode, string[]> = {
  transcribe: ['读取音频', '语音检测', '模型识别', '时间对齐', '写入字幕'],
  ensemble: ['读取音频', '第一遍识别', '第二遍识别', '融合对齐', '写入字幕'],
  translate: ['读取字幕', '连接服务', '逐段翻译', '检查时间轴', '写入译文'],
};

export function fileProgress(progress: number, index: number, total: number) {
  return Math.max(0, Math.min(100, Math.round(progress * total - index * 100)));
}

export function currentTask(progress: number, files: TaskFile[], mode: TaskMode) {
  const index = Math.min(Math.floor(progress / 100 * files.length), Math.max(0, files.length - 1));
  const percent = fileProgress(progress, index, files.length);
  return { index, file: files[index], percent, stageIndex: Math.min(4, Math.floor(percent / 20)), stages: stageLabels[mode] };
}

export function formatDuration(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

// 原型的结构化事件样本；正式接入时由 Python 事件流提供。
export function demoEvents(progress: number, previous: number, files: TaskFile[], mode: TaskMode, scenario: Scenario, now: number): TaskEvent[] {
  const events: TaskEvent[] = [];
  files.forEach((file, index) => {
    stageLabels[mode].forEach((stage, stageIndex) => {
      const threshold = (index + stageIndex / 5) / files.length * 100;
      if (previous < threshold && progress >= threshold) events.push({
        id: `stage-${index}-${stageIndex}`, time: now, level: 'info', fileId: file.id, stage,
        message: stageIndex === 0 ? `开始处理 ${file.name}` : `开始${stage}`,
        detail: `event=stage_started file_index=${index + 1} stage_index=${stageIndex + 1}`,
      });
    });
    const finish = (index + 1) / files.length * 100;
    if (previous < finish && progress >= finish) events.push({
      id: `file-done-${index}`, time: now, level: 'info', fileId: file.id, stage: '文件完成', message: '字幕已生成',
      detail: `output=${file.name.replace(/\.[^.]+$/, '')}.srt`,
    });
  });
  if (scenario === 'warning' && previous < 15 && progress >= 15) events.push({
    id: 'warning-retry', time: now, level: 'warning', fileId: files[0]?.id, stage: '模型识别',
    message: '片段识别超时，重试后已恢复', repeats: 3,
    detail: '合并 3 条同类警告；片段 7 已重新识别，任务继续。',
  });
  if (scenario === 'failure' && previous < 42 && progress >= 42) events.push({
    id: 'failure', time: now, level: 'error', fileId: currentTask(progress, files, mode).file?.id, stage: '任务停止',
    message: '模型内存不足，当前文件未完成', detail: '示例错误：分配模型内存失败。可尝试较小的模型。已完成的字幕保留。',
  });
  return events;
}
