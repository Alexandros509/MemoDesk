import { expect, test, type Page } from '@playwright/test';

async function setSource(page: Page, source: string) {
  await page.evaluate(async (contentMd) => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    await defaultDexieDb.memos.update('memo-seed-1', { contentMd });
  }, source);
  await page.reload();
  await expect(page.getByTestId('mobile-card-header-memo-seed-1')).toBeVisible();
}
async function storedSource(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    return (await defaultDexieDb.memos.get('memo-seed-1')).contentMd as string;
  });
}

test('mobile Done and list-back preserve folded tasks and their original order across reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('mobile-card-header-memo-seed-1')).toBeVisible();
  const source = '- [ ] A pending\n- [x] B preserved\n- [ ] C pending';
  await setSource(page, source);
  await page.getByTestId('mobile-card-header-memo-seed-1').dblclick();
  await expect(page.getByTestId('mobile-focused-view')).toBeVisible();
  await page.getByTestId('mobile-edit-done-btn').click();
  await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);
  expect(await storedSource(page)).toBe(source);
  await page.reload();
  await expect(page.getByTestId('completed-checklist-toggle-mobile-memo-seed-1')).toContainText('(1)');
  await page.getByTestId('mobile-card-header-memo-seed-1').dblclick();
  const editor = page.getByTestId('memo-editor-mobile-focus-memo-seed-1');
  await editor.click(); await editor.press('Control+End'); await page.keyboard.type(' edited');
  await page.getByRole('button', { name: '카드 목록', exact: true }).click();
  await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);
  const edited = await storedSource(page);
  expect(edited).toContain('B preserved');
  expect(edited.indexOf('B preserved')).toBeLessThan(edited.indexOf('C pending'));
  expect(edited).toContain('C pending edited');
  await page.reload();
  await page.getByTestId('completed-checklist-toggle-mobile-memo-seed-1').click();
  await page.getByRole('checkbox', { name: 'B preserved 완료 해제' }).click();
  await expect.poll(() => storedSource(page)).toContain('- [ ] B preserved');
  const restored = await storedSource(page);
  expect(restored.indexOf('B preserved')).toBeLessThan(restored.indexOf('C pending'));
});

test('mobile title-only completion preserves an all-folded note and unchanged code source', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await expect(page.getByTestId('mobile-card-header-memo-seed-1')).toBeVisible();
  for (const source of ['- [x] done A\n- [x] done B', '````markdown\n```\n- [x] code example\n````\n- [x] real task']) {
    await setSource(page, source);
    await page.locator('[data-testid="mobile-card-memo-seed-1"] input[data-memo-title]').fill('제목만 수정');
    await page.getByTestId('mobile-edit-done-btn').click();
    await expect(page.getByTestId('mobile-editor-toolbar')).toHaveCount(0);
    expect(await storedSource(page)).toBe(source);
  }
});

test('selected Obsidian preset text has readable contrast in every theme', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('toggle-sidebar-btn').click();
  await page.getByTestId('open-obsidian-settings-btn').click();
  await expect(page.getByTestId('obsidian-settings-dialog')).toBeVisible();
  const preset = page.getByTestId('obsidian-settings-dialog').getByRole('button', { name: '{YYYY-MM-DD} {title}', exact: true });
  for (const theme of ['light', 'paper', 'dark']) {
    await page.locator('html').evaluate((element, value) => element.setAttribute('data-theme', value), theme);
    const ratio = await preset.evaluate((element) => {
      const rgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
      const luminance = (value: string) => rgb(value).reduce((total, n, i) => total + n * [0.2126, 0.7152, 0.0722][i]!, 0);
      const style = getComputedStyle(element), fg = luminance(style.color), bg = luminance(style.backgroundColor);
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
  }
});
