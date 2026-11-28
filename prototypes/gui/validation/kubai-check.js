async (page) => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:5178/?design=studio');
  await page.getByRole('button', { name: '保存当前方案', exact: true }).waitFor();
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: '保存当前方案', exact: true }).hover();
  await page.getByRole('tooltip', { name: '保存当前方案', exact: true }).waitFor();
  await page.getByRole('button', { name: '添加文件', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.locator('input[type="file"]').setInputFiles({ name: 'unsupported.txt', mimeType: 'text/plain', buffer: Buffer.from('sample') });
  await page.getByRole('alert').waitFor();
  assert((await page.getByRole('alert').textContent()).includes('请选择'), 'Invalid file needs persistent inline error');
  await page.locator('input[type="file"]').setInputFiles({ name: 'local sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('prototype') });
  await page.getByTitle('local sample.wav', { exact: true }).waitFor();
  await page.getByRole('button', { name: '开始处理 4', exact: true }).click();
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  await page.getByRole('button', { name: '字幕成果', exact: true }).click();
  await page.getByRole('button', { name: '查看任务', exact: true }).waitFor();
  await page.getByRole('button', { name: '查看任务', exact: true }).click();
  await page.getByRole('button', { name: '运行日志', exact: true }).click();
  await page.getByRole('heading', { name: '已暂停', exact: true }).waitFor();
  await page.getByRole('button', { name: '取消任务', exact: true }).click();
  await page.getByRole('button', { name: '工作台', exact: true }).click();
  for (const label of ['02 夜航', '03 浮光', '01 晴昼', '03 浮光']) {
    await page.getByRole('button', { name: label, exact: true }).click();
  }
  await page.getByRole('heading', { name: '新建任务', exact: true }).waitFor();
  await page.getByRole('button', { name: '偏好设置', exact: true }).click();
  await page.locator('.preference-row').filter({ hasText: '紧凑文件列表' }).locator('[data-slot="switch-control"]').click();
  assert(await page.getByRole('switch', { name: '紧凑文件列表', exact: true }).isChecked(), 'Switch pointer operation must work');
  await page.getByRole('button', { name: '工作台', exact: true }).click();
  await page.getByRole('button', { name: '详细参数', exact: true }).click();
  await page.getByRole('button', { name: '详细参数', exact: true }).click();
  await page.getByRole('button', { name: '详细参数', exact: true }).click();
  await page.getByRole('slider', { name: '语音检测阈值' }).waitFor();
  console.log('PASS: hover tooltip, persistent import error, real file input, task visibility across navigation, rapid design/disclosure switching, pointer switch');
}
