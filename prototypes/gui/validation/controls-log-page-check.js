async (page) => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const nav = async name => { await click(name); await page.getByRole('heading', { name: name === '工作台' ? '新建任务' : name, exact: true }).waitFor(); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:5178/?design=aura');
  assert((await page.getByRole('navigation', { name: '主导航' }).getByRole('button').allTextContents()).join(',') === '工作台,运行日志,字幕成果,偏好设置', 'Log navigation must be between workspace and results');
  assert(await page.locator('.select__indicator .kubai-duotone, .checkbox__indicator .kubai-duotone, .file-row .icon-button .kubai-duotone').count() === 0, 'Control marks must not have nested icon backgrounds');
  await page.getByRole('checkbox', { name: '保存到源文件旁', exact: true }).press('Space');
  assert(!await page.getByRole('checkbox', { name: '保存到源文件旁', exact: true }).isChecked(), 'Checkbox supports keyboard deselection');
  await page.getByRole('checkbox', { name: '保存到源文件旁', exact: true }).press('Space');
  await click('添加文件');
  await page.getByRole('dialog').waitFor();
  assert(await page.locator('.modal__close-trigger .kubai-duotone').count() === 0, 'Modal close uses a bare X');
  await page.waitForTimeout(550);
  await page.screenshot({ path: 'validation/screenshots/aura-close-after.png' });
  await page.keyboard.press('Escape');
  await nav('偏好设置');
  const row = page.locator('.preference-row').filter({ hasText: '紧凑文件列表' });
  const track = await row.locator('.switch__control').boundingBox();
  const thumbOff = await row.locator('.switch__thumb').boundingBox();
  await row.locator('.switch__control').click();
  await page.waitForTimeout(350);
  const thumbOn = await row.locator('.switch__thumb').boundingBox();
  assert(track.width === 40 && track.height === 24, 'Switch track has consistent pill geometry');
  assert(thumbOn.width === thumbOn.height && thumbOn.x > thumbOff.x + 12, 'Round thumb must visibly travel to selected position');
  await page.screenshot({ path: 'validation/screenshots/aura-switches-after.png' });
  await page.getByRole('switch', { name: '开始任务时打开日志页', exact: true }).press('Space');
  await nav('工作台');
  await click('开始处理 3');
  await page.getByRole('heading', { name: '运行日志', exact: true }).waitFor();
  await page.getByRole('heading', { name: '处理完成', exact: true }).waitFor({ timeout: 15000 });
  await page.getByRole('region', { name: '日志记录', exact: true }).hover();
  await page.mouse.wheel(0, -1000);
  await page.getByText('正在查看历史记录', { exact: true }).waitFor();
  const first = page.locator('.log-entry').first();
  const before = await first.boundingBox();
  const viewportBefore = await page.locator('.structured-logs').boundingBox();
  await nav('字幕成果');
  await nav('运行日志');
  await page.waitForTimeout(550);
  const after = await first.boundingBox();
  const viewportAfter = await page.locator('.structured-logs').boundingBox();
  assert(Math.abs((before.y - viewportBefore.y) - (after.y - viewportAfter.y)) < 2, `Log scroll position must survive navigation: ${before.y - viewportBefore.y} / ${after.y - viewportAfter.y}`);
  assert(!await page.getByRole('switch', { name: '跟随最新日志', exact: true }).isChecked(), 'Navigation must preserve manual reading');
  await page.getByRole('textbox', { name: '搜索日志', exact: true }).fill('字幕已生成');
  await page.getByRole('button', { name: '信息：字幕已生成', exact: true }).first().click();
  await nav('工作台');
  await nav('运行日志');
  assert(await page.getByRole('textbox', { name: '搜索日志', exact: true }).inputValue() === '字幕已生成', 'Search must survive navigation');
  assert(await page.locator('.log-detail-row').count() === 1, 'Expanded details must survive navigation');
  assert(await page.locator('.log-entry').count() === 3, 'Search must remain applied');
  await page.getByRole('textbox', { name: '搜索日志', exact: true }).fill('');
  await click('回到最新');
  for (const [label, design] of [['03 浮光', 'aura'], ['02 夜航', 'midnight'], ['01 晴昼', 'studio']]) {
    await click(label);
    await page.getByRole('heading', { name: '运行日志', exact: true }).waitFor();
    await page.waitForTimeout(1200);
    for (const width of [1440, 900, 600]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(550);
      for (const element of await page.locator('.logs-page > .panel, .log-toolbar, .log-entry').all()) {
        const box = await element.boundingBox();
        assert(box && box.x >= 0 && box.x + box.width <= width + 1, `${design} log page must fit ${width}px`);
      }
      const summary = await page.locator('.log-task-summary').boundingBox();
      const logs = await page.locator('.log-panel').boundingBox();
      assert(summary.y < logs.y, 'Summary must precede logs at every size');
      if (design === 'aura') {
        const header = await page.locator('.horizontal-header').boundingBox();
        const navigation = await page.getByRole('navigation', { name: '主导航' }).boundingBox();
        assert(navigation.y + navigation.height <= header.y + header.height, 'Navigation must remain inside the floating header');
      }
      await page.screenshot({ path: `validation/screenshots/${design}-logs-${width}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  console.log('PASS: nav order, clean glyphs, keyboard checkbox, round switch travel, auto-open logs, scroll/search/detail persistence, log layouts across three themes and widths');
}
