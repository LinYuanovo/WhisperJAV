async (page) => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const issues = [];
  const onConsole = message => {
    if (message.type() === 'warning' && message.text().startsWith('You have Reduced Motion enabled on your device.')) return;
    if (['error', 'warning'].includes(message.type())) issues.push(message.text());
  };
  const onError = error => issues.push(error.message);
  page.on('console', onConsole);
  page.on('pageerror', onError);
  try {
    for (const design of ['studio', 'midnight', 'aura']) {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`http://127.0.0.1:5178/?design=${design}`);
      await page.getByRole('button', { name: '开始处理 3', exact: true }).waitFor();
      await page.waitForTimeout(550);
      await page.screenshot({ path: `validation/screenshots/${design}.png`, fullPage: true });
      const start = await page.getByRole('button', { name: '开始处理 3', exact: true }).boundingBox();
      assert(start && start.y + start.height <= 1000, `${design}: main action should be visible at desktop size`);
      await page.getByRole('button', { name: 'Whisper large-v3 识别模型', exact: true }).click();
      await page.getByRole('option', { name: 'Qwen3-ASR', exact: true }).waitFor();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Qwen3-ASR 识别模型', exact: true }).waitFor();
      for (const [width, height] of [[900, 800], [600, 900]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(600);
        await page.getByRole('button', { name: '开始处理 3', exact: true }).scrollIntoViewIfNeeded();
        for (const panel of await page.locator('.panel').all()) {
          const box = await panel.boundingBox();
          assert(box && box.x >= -1 && box.x + box.width <= width + 1, `${design}: panel outside ${width}px viewport`);
        }
        await page.screenshot({ path: `validation/screenshots/${design}-${width}.png`, fullPage: true });
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('http://127.0.0.1:5178/?design=studio');
    await page.getByRole('button', { name: '开始处理 3', exact: true }).waitFor();
    assert(await page.locator('html').getAttribute('data-motion') === 'reduced', 'System reduced-motion preference must be honored');
    await page.getByRole('button', { name: '02 夜航', exact: true }).click();
    await page.getByRole('heading', { name: '任务控制台' }).waitFor();
    assert(await page.locator('html').getAttribute('data-motion') === 'reduced', 'Reduced motion must survive design switching');
    assert(issues.length === 0, `Console issues: ${issues.join('; ')}`);
    console.log('PASS: three designs at 1440/900/600px, visible desktop action, keyboard selectors, reduced motion, no unexpected console errors/warnings');
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onError);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
}
