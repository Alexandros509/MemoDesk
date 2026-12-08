import { expect, test, type Page } from '@playwright/test';

async function savedSource(page: Page, memoId: string) {
  return page.evaluate(async (id) => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    return (await defaultDexieDb.memos.get(id)).contentMd as string;
  }, memoId);
}

for (const mode of ['split', 'canvas'] as const) {
  test(`PC ${mode} and expanded editing expose strikethrough and persist apply/remove`, async ({ page }) => {
    // Allow cold Vite module loading plus the two persistence reloads on busy CI hosts.
    test.setTimeout(60_000);
    await page.goto('/');
    if (mode === 'canvas') await page.getByTestId('mode-canvas-btn').click();
    const id = 'memo-seed-2';
    const card = page.getByTestId(`${mode === 'canvas' ? 'canvas-card' : 'memo-tile'}-${id}`);
    const editor = page.getByTestId(`memo-editor-${mode === 'canvas' ? 'canvas-' : ''}${id}`);
    const toolbar = card.getByRole('group', { name: '본문 서식', exact: true });
    const strike = toolbar.getByRole('button', { name: '취소선', exact: true });
    await expect(strike).toBeVisible();
    // Playwright considers opacity:0 visible, so explicitly check ancestors too.
    await page.mouse.move(0, 0);
    expect(await toolbar.evaluate((element) => {
      let opacity = 1;
      for (let current: Element | null = element; current; current = current.parentElement) opacity *= Number(getComputedStyle(current).opacity);
      return opacity;
    })).toBeGreaterThan(0.5);
    await editor.fill('PC 취소선 확인');
    await expect.poll(() => savedSource(page, id)).toContain('PC 취소선 확인');
    const originalFormatting = await savedSource(page, id);
    await editor.press('Control+A');
    await strike.click();
    await expect(strike).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.locator('s, del')).toHaveText('PC 취소선 확인');
    await expect.poll(() => savedSource(page, id)).toContain('~~PC 취소선 확인~~');
    await page.reload();
    await expect(editor.locator('s, del')).toHaveText('PC 취소선 확인');
    await card.hover();
    await card.getByRole('button', { name: '집중 확대', exact: true }).click();
    const overlay = page.getByTestId('focus-overlay');
    const expanded = overlay.getByTestId(`memo-editor-${id}-focus`);
    const expandedStrike = overlay.getByRole('button', { name: '취소선', exact: true });
    await expect(expandedStrike).toBeVisible();
    await expanded.focus(); await expanded.press('Control+A');
    await expect(expandedStrike).toHaveAttribute('aria-pressed', 'true');
    // Keyboard activation must restore the selected editor range too.
    await expandedStrike.focus(); await expandedStrike.press('Enter');
    await expect(expandedStrike).toHaveAttribute('aria-pressed', 'false');
    await expect(expanded.locator('s, del')).toHaveCount(0);
    await expect.poll(() => savedSource(page, id)).toBe(originalFormatting);
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await page.reload();
    await expect(editor).toHaveText('PC 취소선 확인');
    await expect(editor.locator('s, del')).toHaveCount(0);
  });
}
