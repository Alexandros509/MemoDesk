import { expect, test, type Locator, type Page } from '@playwright/test';

async function nativeDesktopFlag(page: Page, enabled: boolean, desktopOS: 'windows' | 'macos') {
  await page.evaluate(async ({ isDesktopNative, desktopOS }) => {
    // Import the module URL actually loaded by the app, including Vite's HMR query.
    const moduleUrl = performance.getEntriesByType('resource').map(entry => entry.name)
      .find(url => new URL(url).pathname === '/src/application/store/useMemoDeskStore.ts');
    if (!moduleUrl) throw new Error('Application store module was not loaded');
    const { useMemoDeskStore } = await import(moduleUrl);
    // StrictMode may complete its second bootstrap after the first shell render.
    // Keep this test-only platform override for this page's lifetime.
    const override = { isDesktopNative, desktopOS, lowMemorySupported: desktopOS === 'windows' };
    useMemoDeskStore.subscribe((state: { isDesktopNative: boolean; desktopOS: string }) => {
      if (state.isDesktopNative !== isDesktopNative || state.desktopOS !== desktopOS) useMemoDeskStore.setState(override);
    });
    useMemoDeskStore.setState(override);
  }, { isDesktopNative: enabled, desktopOS });
}

function ctrlT(target: Locator, overrides: Pick<KeyboardEventInit, 'ctrlKey' | 'repeat' | 'isComposing' | 'altKey' | 'shiftKey' | 'metaKey'> = {}) {
  return target.evaluate((element, init) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 't', code: 'KeyT', ctrlKey: true, ...init });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  }, overrides);
}

for (const desktopOS of ['windows', 'macos'] as const) {
for (const mode of ['split', 'canvas'] as const) {
  test(`native ${desktopOS} flag: strike shortcut toggles and saves in ${mode} and focus editing`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await nativeDesktopFlag(page, true, desktopOS);
    const shortcut = (target: Locator, overrides: Parameters<typeof ctrlT>[1] = {}) =>
      ctrlT(target, { ...(desktopOS === 'macos' ? { ctrlKey: false, metaKey: true } : {}), ...overrides });
    const tooltip = desktopOS === 'macos' ? '취소선 (⌘+T)' : '취소선 (Ctrl+T)';
    if (mode === 'canvas') await page.getByTestId('mode-canvas-btn').click();
    const id = 'memo-seed-2';
    const card = page.getByTestId(`${mode === 'canvas' ? 'canvas-card' : 'memo-tile'}-${id}`);
    const body = page.getByTestId(`memo-editor-${mode === 'canvas' ? 'canvas-' : ''}${id}`);
    const strike = card.getByRole('button', { name: '취소선', exact: true });
    await strike.hover(); await expect(page.getByRole('tooltip')).toHaveText(tooltip);
    await expect(strike).toHaveAttribute('aria-keyshortcuts', desktopOS === 'macos' ? 'Meta+T' : 'Control+T');
    await body.fill('shortcut text'); await body.press('Control+A');
    if (desktopOS === 'macos') expect(await ctrlT(body)).toBe(false);
    expect(await shortcut(body)).toBe(true);
    await expect(body.locator('s, del')).toHaveText('shortcut text');
    await expect(strike).toHaveAttribute('aria-pressed', 'true');
    expect(await shortcut(body, { repeat: true })).toBe(true);
    await expect(body.locator('s, del')).toHaveText('shortcut text');
    expect(await shortcut(body, { isComposing: true })).toBe(false);
    expect(await shortcut(body, { altKey: true })).toBe(false);
    expect(await shortcut(body, { shiftKey: true })).toBe(false);
    await expect(body.locator('s, del')).toHaveText('shortcut text');
    await strike.hover(); await expect(page.getByRole('tooltip')).toHaveText(tooltip);
    const title = card.locator('input[data-memo-title]');
    await title.focus(); expect(await shortcut(title)).toBe(false);
    await expect(body.locator('s, del')).toHaveText('shortcut text');
    await card.getByRole('button', { name: '집중 확대', exact: true }).click();
    const expanded = page.getByTestId('focus-overlay').getByTestId(`memo-editor-${id}-focus`);
    await expanded.focus(); await expanded.press('Control+A');
    expect(await shortcut(expanded)).toBe(true);
    await expect(expanded.locator('s, del')).toHaveCount(0);
    expect(await shortcut(expanded)).toBe(true);
    await expect(expanded.locator('s, del')).toHaveText('shortcut text');
    await expect.poll(() => page.evaluate(async (memoId) => {
      const modulePath = '/src/infrastructure/persistence/dexieDb.ts';
      const { defaultDexieDb } = await import(modulePath);
      return (await defaultDexieDb.memos.get(memoId)).contentMd as string;
    }, id)).toContain('~~shortcut text~~');
    await page.reload();
    await expect(body.locator('s, del')).toHaveText('shortcut text');
  });
}
}

test('web Ctrl+T is not intercepted and help explains the PC-only shortcut', async ({ page }) => {
  await page.goto('/');
  const body = page.getByTestId('memo-editor-memo-seed-2');
  await body.fill('web text'); await body.press('Control+A');
  expect(await ctrlT(body)).toBe(false);
  expect(await ctrlT(body, { ctrlKey: false, metaKey: true })).toBe(false);
  await expect(body.locator('s, del')).toHaveCount(0);
  const strike = page.getByTestId('memo-tile-memo-seed-2').getByRole('button', { name: '취소선', exact: true });
  await strike.hover(); await expect(page.getByRole('tooltip')).toHaveText('취소선');
  await page.keyboard.press('Control+k');
  await page.getByTestId('command-palette').getByRole('option', { name: '도움말·단축키·태그 설정', exact: true }).click();
  const help = page.getByTestId('help-settings-dialog');
  await expect(help).toContainText('PC 앱 본문 편집 중 취소선');
  await expect(help).toContainText('웹에서는 Ctrl+T가 브라우저 새 탭 단축키입니다.');
  await expect(help).toContainText('Mac에서는 ⌘+T입니다.');
});
