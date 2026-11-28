async page => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const catalog = await (await page.request.get('http://127.0.0.1:5178/validation/desktop-catalog.json')).json();
  const calls = [];
  let mode = 'transcribe', state = 'idle', started = 0, progress = null, finish = false;
  let events = [], sequence = 0, failStart = false, failPoll = false;
  const add = (level, message, fileId) => events.push({ id: String(++sequence), sequence, level, message, fileId, time: Date.now(), stage: '进程输出' });
  const input = { id: 'C:/fixtures/sample.wav', path: 'C:/fixtures/sample.wav', name: 'sample.wav', directory: false, bytes: 2048 };
  const invoke = async (method, args) => {
    calls.push({ method, args });
    if (method === 'get_desktop_catalog') return catalog;
    if (method === 'list_presets') return {success:true,presets:[]};
    if (method === 'select_files' || method === 'select_srt_files') return { success: true, paths: [input.path] };
    if (method === 'select_folder') return { success: true, path: 'C:/fixtures/folder' };
    if (method === 'inspect_desktop_paths') return { success: true, files: args[0].map(path => ({ ...input, id: path, path })), rejected: [] };
    if (method === 'start_desktop_task') {
      if (failStart) return { success: false, error: '测试启动失败' };
      await new Promise(resolve => setTimeout(resolve, 500));
      mode = args[0]; state = 'running'; started = Date.now(); events = []; finish = false; progress = null;
      add('info', '启动真实桥接测试', input.name);
      return { success: true };
    }
    if (method === 'cancel_desktop_task') { state = 'cancelled'; add('warning', '任务已取消', input.name); return { success: true }; }
    if (method === 'get_desktop_snapshot') {
      if (failPoll) throw new Error('测试连接中断');
      return { success: true, mode, started_at: started, stopped_at: state === 'running' ? 0 : Date.now(), status: { status: state, progress, current_file: started ? input.name : null, files_current: started ? 1 : 0, files_total: started ? 1 : 0 }, events: events.filter(event => event.sequence > args[0]), cursor: sequence, retained_from: events[0]?.sequence ?? 0, results: finish ? [{ path: input.path, state: 'suspect', output: 'C:/fixtures/sample.srt', output_available: true, subtitle_count: 1, coverage: 'low', coverage_ratio: .2, detail: '字幕里程偏低，需要检查' }] : [] };
    }
    if (method === 'read_desktop_subtitle') return { success: true, text: '1\n00:00:00,000 --> 00:00:01,000\n本地字幕样例\n' };
    return { success: true };
  };
  const methods = ['get_desktop_catalog', 'get_desktop_snapshot', 'select_files', 'select_srt_files', 'select_folder', 'inspect_desktop_paths', 'start_desktop_task', 'cancel_desktop_task', 'read_desktop_subtitle', 'save_gui_settings', 'save_translation_tab_state', 'open_output_folder', 'export_desktop_logs', 'list_presets', 'save_desktop_workspace'];
  // A test-only bridge, installed before app startup; never reaches a real inference endpoint.
  await page.exposeFunction('__desktopFixtureCall', invoke);
  await page.addInitScript(methods => { window.pywebview = { api: {} }; setTimeout(() => { window.pywebview.api = Object.fromEntries(methods.map(method => [method, (...args) => window.__desktopFixtureCall(method, args)])); window.dispatchEvent(new Event('pywebviewready')); }, 700); }, methods);
  const issues = [];
  const onConsole = message => { if (message.type() === 'error') issues.push(message.text()); };
  page.on('console', onConsole);
  const onError = error => issues.push(error.message);
  page.on('pageerror', onError);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const nav = async name => { await click(name); await page.getByRole('heading', { name: name === '工作台' ? '新建任务' : name, exact: true }).waitFor(); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:5178/desktop.html');
  await page.getByText('本地已连接', { exact: true }).waitFor();
  assert(await page.locator('.task-monitor, .log-panel').count() === 0, 'Workspace must have no duplicate monitor or logs');
  await click('添加文件');
  await page.getByTitle(input.path).waitFor();
  await page.locator('.field-select').filter({ has: page.getByText('识别流程', { exact: true }) }).getByRole('button').click();
  assert(await page.getByRole('option').locator('[data-slot="list-box-item-indicator"][data-visible="true"]').count() === 1, 'Only selected option has a check');
  await page.keyboard.press('Escape');
  await click('开始处理');
  await page.getByRole('button', { name: '请稍候', exact: true }).waitFor();
  assert(await page.getByRole('button', { name: '请稍候', exact: true }).isDisabled(), 'Start must disable while bridge call is pending');
  await page.getByRole('heading', { name: '运行日志', exact: true }).waitFor();
  await page.getByRole('heading', { name: '处理中', exact: true }).waitFor();
  assert(await page.getByRole('progressbar').getAttribute('aria-valuenow') === null, 'Unknown progress must stay unknown');
  const start = calls.find(call => call.method === 'start_desktop_task');
  assert(start.args[0] === 'transcribe' && start.args[1].inputs[0] === input.path && start.args[1].output_dir === 'source', 'Native paths and output sentinel must reach Python');
  progress = 36; add('warning', '测试警告：请检查该片段', input.name);
  await page.getByRole('button', { name: '警告：测试警告：请检查该片段' }).waitFor();
  await click('导出');
  assert(calls.some(call => call.method === 'export_desktop_logs'), 'Log export must use native file dialog');
  await page.screenshot({ path: 'validation/screenshots/desktop-live-logs.png', fullPage: true });
  await nav('字幕成果'); await nav('运行日志');
  assert(await page.getByRole('progressbar').getAttribute('aria-valuenow') === '36', 'State polling survives page switch');
  failPoll = true;
  await page.getByRole('alert').filter({ hasText: '测试连接中断' }).waitFor();
  failPoll = false;
  await page.getByText('本地已连接', { exact: true }).waitFor();
  await click('关闭提示');
  finish = true; state = 'completed'; progress = 100; add('info', '任务结束', input.name);
  await page.getByRole('heading', { name: '处理结束', exact: true }).waitFor();
  await nav('字幕成果');
  await page.getByText('需检查', { exact: true }).waitFor();
  await click('预览字幕');
  await page.getByText(/本地字幕样例/).waitFor();
  await page.keyboard.press('Escape');
  await nav('工作台');
  await click('专家模式');
  await page.getByRole('heading', { name: '第 1 遍', exact: true }).waitFor();
  await click('开始处理');
  await page.getByRole('heading', { name: '处理中', exact: true }).waitFor();
  const ensemble = calls.filter(call => call.method === 'start_desktop_task').at(-1);
  assert(ensemble.args[0] === 'ensemble' && ensemble.args[1].pass1.pipeline === 'cohere-crispasr', 'Saved ensemble pipeline must reach Python');
  assert(ensemble.args[1].pass2.enabled === false, 'Disabled second pass must remain off');
  await click('取消任务');
  await page.getByRole('heading', { name: '已取消', exact: true }).waitFor();
  await nav('工作台'); await click('AI 字幕翻译');
  await click('添加文件');
  const provider = page.locator('.field-select').filter({ has: page.getByText('翻译服务', { exact: true }) });
  await provider.getByRole('button').click();
  await page.getByRole('option', { name: 'Ollama', exact: true }).click();
  await page.getByRole('textbox', { name: '翻译模型', exact: true }).fill('fixture-model');
  failStart = true;
  await click('开始处理');
  await page.getByRole('alert').filter({ hasText: '测试启动失败' }).waitFor();
  failStart = false;
  await click('开始处理');
  await page.getByRole('heading', { name: '处理中', exact: true }).waitFor();
  const translation = calls.filter(call => call.method === 'start_desktop_task').at(-1);
  assert(translation.args[0] === 'translate' && translation.args[1].provider === 'ollama' && translation.args[1].model === 'fixture-model', 'Translation fields must map to API contract');
  await click('取消任务'); await page.getByRole('heading', { name: '已取消', exact: true }).waitFor();
  await nav('偏好设置'); await click('保存设置');
  await page.getByText('设置已保存', { exact: true }).waitFor();
  assert(!JSON.stringify(calls.filter(call => call.method.startsWith('save_'))).includes('api_key'), 'Session key must not be persisted');
  await nav('工作台'); await click('基础模式');
  for (const width of [1440, 900, 600]) {
    await page.setViewportSize({ width, height: 1000 }); await page.waitForTimeout(400);
    for (const panel of await page.locator('.panel').all()) { const box = await panel.boundingBox(); assert(box.x >= 0 && box.x + box.width <= width + 1, `Desktop UI fits ${width}`); }
    await page.screenshot({ path: `validation/screenshots/desktop-live-${width}.png`, fullPage: true });
  }
  assert(issues.length === 0, issues.join('; '));
  page.off('pageerror', onError); page.off('console', onConsole);
  console.log('PASS: desktop bridge contract, three task modes, unknown progress, cancel, failure recovery, disconnect recovery, outcomes, subtitle preview, persistence, responsive layouts');
}
