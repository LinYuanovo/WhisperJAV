async page => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const catalog = await (await page.request.get('http://127.0.0.1:5178/validation/desktop-catalog.json')).json();
  catalog.translation_tabs.state = { srt: { provider: 'custom', model: 'base', customModel: 'standalone-model' }, ensemble: { provider: 'ollama', modelOverride: 'ensemble-model' } };
  const schemas = await (await page.request.get('http://127.0.0.1:5178/validation/desktop-schemas.json')).json();
  const calls = [], presets = {};
  let workspace = {}, sequence = 0, started = 0, mode = 'transcribe', state = 'idle';
  const invoke = async (method, args) => {
    calls.push({ method, args });
    if (method === 'get_desktop_catalog') return { ...catalog, workspace };
    if (method === 'get_desktop_pass_schema') return schemas[args[0].pipeline];
    if (method === 'get_desktop_snapshot') return { success: true, mode, started_at: started, status: { status: state, progress: null }, events: [], results: [], cursor: sequence };
    if (method === 'select_files' || method === 'select_srt_files') return { success: true, paths: ['C:/fixtures/clip.wav'] };
    if (method === 'inspect_desktop_paths') return { success: true, files: args[0].map(path => ({ id: path, path, name: 'clip.wav', bytes: 2048 })), rejected: [] };
    if (method === 'list_presets') return { success: true, presets: Object.keys(presets).map(name => ({ name, pipeline: presets[name].pipeline })) };
    if (method === 'save_preset') { presets[args[0]] = args[1]; return { success: true }; }
    if (method === 'load_preset') return { success: true, preset: presets[args[0]] };
    if (method === 'delete_preset') { delete presets[args[0]]; return { success: true }; }
    if (method === 'save_desktop_workspace') { workspace = args[0]; return { success: true }; }
    if (method === 'start_desktop_task') { state = 'running'; mode = args[0]; started = Date.now(); return { success: true }; }
    if (method === 'cancel_desktop_task') { state = 'cancelled'; return { success: true }; }
    if (method === 'start_desktop_check') { state = 'running'; started = Date.now(); return { success: true }; }
    if (method === 'select_xxl_exe') return { success: true, path: 'C:/tools/xxl.exe' };
    if (method === 'get_crispasr_status' || method === 'get_chronosjav_crispasr_status') return { success: true, lines: ['Model ready'], can_run: true };
    if (method === 'detect_ollama') return { success: true, installed: true, running: true, base_url: 'http://127.0.0.1:11434' };
    if (method === 'list_ollama_models') return { success: true, models: [{name:'fixture:7b',size:1024}] };
    if (method === 'get_ollama_curated_models') return { success: true, models: [{ model: 'fixture:7b', label: 'Fixture', size: '1 GB' }] };
    if (method === 'recommend_ollama_model') return { success: true, model: 'fixture:7b', note: 'Recommended' };
    if (method === 'test_desktop_provider') return { success: true, message: 'Connected', models: ['api-model'] };
    if (method === 'check_for_updates') return { success: true, current_version: '1.10.3', latest_version: '1.10.4', update_available: true, release_notes: 'Fixture release', release_url: 'https://example.invalid/releases' };
    return { success: true };
  };
  const methods = ['get_desktop_catalog','get_desktop_snapshot','get_desktop_pass_schema','select_files','select_srt_files','inspect_desktop_paths','list_presets','load_preset','save_preset','delete_preset','save_desktop_workspace','save_gui_settings','save_translation_tab_state','start_desktop_task','cancel_desktop_task','start_desktop_check','select_xxl_exe','get_crispasr_status','get_chronosjav_crispasr_status','detect_ollama','list_ollama_models','get_ollama_curated_models','recommend_ollama_model','pull_ollama_model','test_desktop_provider','save_translation_settings','check_for_updates','dismiss_update_notification','open_url','open_guide','set_ui_language'];
  await page.exposeFunction('__fullMigrationCall', invoke);
  await page.addInitScript(methods => { window.pywebview = { api: Object.fromEntries(methods.map(method => [method, (...args) => window.__fullMigrationCall(method, args)])) }; }, methods);
  const errors = []; const onError = error => errors.push(error.message); page.on('pageerror', onError);
  const click = name => page.getByRole('button', { name, exact: true }).last().click();
  const choose = async (scope, label, value) => { await scope.locator('.field-select').filter({ has: page.getByText(label, { exact: true }) }).getByRole('button').click(); await page.getByRole('option', { name: value, exact: true }).click(); };
  const nav = async name => { await click(name); await page.getByRole('heading', { name: name === '工作台' ? '新建任务' : name, exact: true }).waitFor(); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:5178/desktop.html');
  await page.getByText('本地已连接', { exact: true }).waitFor();
  await click('添加文件'); await click('专家模式');
  const first = page.locator('.live-pass').first();
  await page.setViewportSize({ width: 600, height: 900 });
  await first.getByRole('button', { name: /参数设置/ }).click();
  await page.getByRole('dialog').locator('.parameter-field').first().waitFor();
  await page.waitForTimeout(550);
  const modalBox = await page.getByRole('dialog').boundingBox();
  assert(modalBox.x >= 0 && modalBox.x + modalBox.width <= 601, 'Populated parameter dialog fits a narrow window');
  await page.screenshot({ path: 'validation/screenshots/parameters-populated-600.png' });
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).last().click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await first.getByRole('button', { name: /参数设置/ }).click();
  await page.getByRole('dialog').waitFor();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: '搜索参数', exact: true }).fill('max_group');
  const param = dialog.locator('.parameter-field input').first();
  await param.fill('12');
  await dialog.getByRole('textbox', { name: '预设名称' }).fill('migration-preset');
  await dialog.getByRole('button', { name: '保存预设', exact: true }).click();
  await dialog.getByRole('button', { name: '应用参数', exact: true }).click();
  assert(presets['migration-preset'].params.max_group_duration_s === 12, 'Preset preserves numeric VAD override');
  await choose(first, '流程', catalog.options['pass1-pipeline'].find(p => p.id === 'qwen').label);
  await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
  await first.getByRole('button', { name: /参数设置/ }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: '搜索参数' }).fill('chunk_threshold');
  await page.getByRole('dialog').locator('.parameter-field input').first().fill('500');
  await click('应用参数');
  await click('开始处理'); await page.getByRole('heading', { name: '处理中', exact: true }).waitFor();
  let start = calls.filter(call => call.method === 'start_desktop_task').at(-1);
  assert(start.args[1].pass1.pipeline === 'qwen' && start.args[1].pass1.params.chunk_threshold_ms === 500, 'Qwen edits reach task payload');
  await click('取消任务'); await nav('工作台');
  await choose(first, '选择预设', 'migration-preset'); await first.getByRole('button', { name: '加载预设', exact: true }).click();
  await first.getByRole('button', { name: /参数设置/ }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: '搜索参数' }).fill('max_group');
  assert(await page.getByRole('dialog').locator('.parameter-field input').first().inputValue() === '12', 'Loaded preset restores custom values');
  await page.getByRole('dialog').locator('.parameter-field input').first().fill('-5');
  assert(await page.getByRole('dialog').getByRole('button',{name:'应用参数',exact:true}).isDisabled(), 'Invalid numeric edits must not be applied');
  await page.getByRole('dialog').locator('.parameter-field input').first().fill('12');
  await click('删除预设'); await click('确认');
  assert(!presets['migration-preset'], 'Preset deletion reaches Python');
  await click('取消');
  await nav('偏好设置'); await click('保存设置'); await page.getByText('设置已保存', { exact: true }).waitFor();
  assert(workspace.pass1.params.max_group_duration_s === 12, 'Workspace persistence retains pass customization');
  const remember = page.getByRole('switch', { name: '自动记住处理配置', exact: true });
  await remember.press('Space'); await page.waitForTimeout(650);
  assert(calls.filter(call => call.method === 'save_gui_settings').at(-1).args[0].rememberSettings === true, 'Remember switch enables automatic persistence');
  await remember.press('Space'); await page.waitForTimeout(450);
  assert(calls.filter(call => call.method === 'save_gui_settings').at(-1).args[0].rememberSettings === false, 'Remember switch can be turned off');
  await page.reload(); await page.getByText('本地已连接', { exact: true }).waitFor();
  await click('专家模式');
  await first.getByRole('button', { name: /自定义参数/ }).waitFor();
  // Every pipeline has an operable parameter editor or the external program fields.
  for (const pipeline of ['transformers', 'anime-whisper', 'moss-crispasr', 'fidelity', 'xxl']) {
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await choose(first, '流程', catalog.options['pass1-pipeline'].find(p => p.id === pipeline).label);
    await page.waitForTimeout(450);
    if (await page.getByRole('heading', { name: '切换配置', exact: true }).count()) await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
    if (pipeline === 'xxl') { await first.getByRole('button', { name: '选择程序', exact: true }).click(); assert(await page.getByRole('textbox', { name: 'XXL 程序路径' }).inputValue() === 'C:/tools/xxl.exe', 'XXL native picker works'); }
    else { await first.getByRole('button', { name: /参数设置/ }).click(); await page.getByRole('dialog').locator('.parameter-field').first().waitFor(); await page.waitForTimeout(550); await page.screenshot({ path: `validation/screenshots/parameters-${pipeline}.png` }); await click('取消'); }
  }
  await click('添加文件');
  await page.getByText('任务完成后翻译',{exact:true}).click();
  assert(await page.getByRole('textbox', { name: '最大重试', exact: true }).count() === 0, 'Integrated translation only offers fields supported by its backend');
  await click('开始处理'); await page.getByRole('heading',{name:'处理中',exact:true}).waitFor();
  const combined = calls.filter(call => call.method === 'start_desktop_task').at(-1);
  assert(combined.args[1].translate === true && combined.args[1].translate_provider, 'Post-transcription translation is in the same task payload');
  assert(combined.args[1].translate_provider === 'ollama' && combined.args[1].translate_model === 'ensemble-model', 'Legacy ensemble provider and model remain separate from standalone translation');
  await click('取消任务'); await page.getByRole('heading',{name:'已取消',exact:true}).waitFor();
  await nav('偏好设置');
  assert(await page.getByRole('textbox', { name: '翻译模型', exact: true }).inputValue() === 'standalone-model', 'Standalone custom model survives ensemble edits and workspace restore');
  await click('检查服务'); await page.getByText(/Ollama ·/).waitFor();
  await click('推荐模型'); await page.getByRole('textbox', { name: '模型名称' }).waitFor();
  await click('下载模型'); await page.getByRole('dialog').getByRole('button', { name: '下载模型', exact: true }).click();
  await page.getByText('下载完成', { exact: true }).waitFor();
  await click('检查连接'); await page.getByText('已连接', { exact: true }).waitFor();
  await click('保存翻译设置');
  assert(calls.filter(call => call.method === 'save_translation_settings').at(-1).args[0].apiKey === undefined, 'Keys need an explicit opt-in to persist');
  await click('检查更新'); await page.getByText('Fixture release', { exact: true }).waitFor();
  await click('打开发布页面'); assert(calls.some(call => call.method === 'open_url'), 'Release page uses native URL action');
  await choose(page, '界面语言', 'English');
  await page.getByRole('button', { name: 'Workspace', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await page.getByRole('heading', { name: 'New task', exact: true }).waitFor();
  await page.screenshot({ path: 'validation/screenshots/desktop-english.png', fullPage: true });
  workspace = {}; catalog.settings.settings.pass1Preset = 'missing-preset';
  await page.reload(); await page.getByText('本地已连接', { exact: true }).waitFor();
  await click('添加文件'); await click('专家模式');
  await page.getByRole('alert').filter({ hasText: '预设恢复失败' }).waitFor();
  assert(await page.getByRole('button', { name: '开始处理', exact: true }).isDisabled(), 'A missing saved preset must not silently run defaults');
  await choose(first, '流程', catalog.options['pass1-pipeline'].find(p => p.id === 'qwen').label);
  assert(await page.getByRole('button', { name: '开始处理', exact: true }).isEnabled(), 'Explicit pass configuration resolves the missing preset');
  assert(errors.length === 0, errors.join('; ')); page.off('pageerror', onError);
  console.log('PASS: custom parameters, preset save/load, workspace restore, Qwen payload, all engine editors, XXL, Ollama actions, provider key policy, updates and language switching');
}
