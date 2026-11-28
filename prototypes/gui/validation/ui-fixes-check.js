async page => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const design of ['aura', 'studio', 'midnight']) {
    await page.goto(`http://127.0.0.1:5178/?design=${design}`);
    await page.getByRole('button', { name: '开始处理 3', exact: true }).waitFor();
    assert(await page.locator('.task-monitor, .log-panel').count() === 0, 'Workspace must not render task monitor or logs');
    await page.getByRole('button', { name: 'Whisper large-v3 识别模型', exact: true }).click();
    const indicators = page.getByRole('option').locator('[data-slot="list-box-item-indicator"][data-visible="true"]');
    assert(await indicators.count() === 1, 'Exactly one option must show a selection mark');
    await page.getByRole('option', { name: 'Qwen3-ASR', exact: true }).click();
    await page.getByRole('button', { name: 'Qwen3-ASR 识别模型', exact: true }).click();
    assert(await indicators.count() === 1, 'Selection mark must move after changing model');
    assert(await page.getByRole('option', { name: 'Qwen3-ASR', exact: true }).getAttribute('aria-selected') === 'true', 'Selection must match current model');
    if (design === 'aura') await page.screenshot({ path: 'validation/screenshots/aura-dropdown-fixed.png' });
    await page.getByRole('option', { name: 'Qwen3-ASR', exact: true }).click();
    await page.getByRole('listbox').waitFor({ state: 'hidden' });
    await page.waitForTimeout(250);
    const checkbox = page.getByRole('checkbox', { name: '保存到源文件旁', exact: true });
    await checkbox.focus();
    await checkbox.press('Space');
    assert(!await checkbox.isChecked(), 'Uncheck should work');
    await checkbox.press('Space');
    assert(await checkbox.isChecked(), 'Check should work');
    await page.getByRole('button', { name: '运行日志', exact: true }).click();
    await page.getByRole('region', { name: '任务状态', exact: true }).waitFor();
    assert(await page.locator('.task-monitor').count() === 1, 'Task monitor belongs only to log page');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:5178/?design=aura');
  const checkbox = page.getByRole('checkbox', { name: '保存到源文件旁', exact: true });
  await checkbox.press('Space'); await checkbox.press('Space');
  assert(await checkbox.isChecked(), 'Reduced motion preserves checkbox selection');
  assert(await page.locator('html').getAttribute('data-motion') === 'reduced', 'System motion preference is honored');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('PASS: workspace has no monitor, one selected dropdown mark in all themes, checkbox pointer/keyboard states and reduced motion');
}
