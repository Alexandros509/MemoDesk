import { expect, test, type Page } from '@playwright/test';

test.setTimeout(60_000);

async function preparePlainMemo(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('desktop-shell')).toBeVisible();
  await page.evaluate(async () => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    await defaultDexieDb.memos.update('memo-seed-2', { contentMd: '', plainText: '' });
  });
  await page.reload();
}

async function storedSource(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    return (await defaultDexieDb.memos.get('memo-seed-2')).contentMd as string;
  });
}

test('keeps leading, consecutive and trailing Enter paragraphs across board switches and reload', async ({ page }) => {
  await preparePlainMemo(page);
  const split = page.getByTestId('memo-editor-memo-seed-2');
  await split.click(); await split.press('Enter');
  await page.keyboard.type('first line');
  await split.press('Enter'); await split.press('Enter');
  await page.keyboard.type('last line');
  await split.press('Enter'); await split.press('Enter');
  const paragraphs = ['', 'first line', '', 'last line', '', ''];
  await expect(split.locator(':scope > p')).toHaveText(paragraphs);
  await expect.poll(() => storedSource(page)).toContain('last line');
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas.locator(':scope > p')).toHaveText(paragraphs);
  await page.getByTestId('mode-split-btn').click();
  await expect(split.locator(':scope > p')).toHaveText(paragraphs);
  const saved = await storedSource(page);
  await page.reload();
  await expect(split.locator(':scope > p')).toHaveText(paragraphs);
  expect(await storedSource(page)).toBe(saved);
});

test('keeps consecutive and trailing Shift+Enter breaks across board switches and reload', async ({ page }) => {
  await preparePlainMemo(page);
  const split = page.getByTestId('memo-editor-memo-seed-2');
  await split.fill('first'); await split.press('End');
  await split.press('Shift+Enter'); await split.press('Shift+Enter');
  await page.keyboard.type('last'); await split.press('Shift+Enter');
  await expect(split.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(3);
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(3);
  await page.reload();
  await expect(canvas.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(3);
  await expect(canvas).toContainText('first'); await expect(canvas).toContainText('last');
});

test('keeps blank lines inside fenced code when serializing an edited document', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/src/presentation/components/editor/markdownCodec.ts';
    const { tipTapHtmlToMarkdown } = await import(path);
    return tipTapHtmlToMarkdown('<pre><code>first\n\n\nlast\n</code></pre>');
  });
  expect(result).toBe('```\nfirst\n\n\nlast\n```');
});

async function prepareCanvas(page: Page, neighborX = 280, movingWidth = 240) {
  await page.goto('/');
  await expect(page.getByTestId('desktop-shell')).toBeVisible();
  await page.evaluate(async ({ neighborX, movingWidth }) => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    await defaultDexieDb.workspaces.update('ws-work', {
      viewMode: 'canvas',
      canvasItems: [
        { memoId: 'memo-seed-1', x: 20, y: 20, width: movingWidth, height: 200, zIndex: 1 },
        { memoId: 'memo-seed-2', x: neighborX, y: 20, width: 240, height: 200, zIndex: 2 },
        { memoId: 'memo-seed-3', x: 20, y: 400, width: 240, height: 180, zIndex: 3 },
      ],
    });
  }, { neighborX, movingWidth });
  await page.reload();
}

test('holds neighbors at shallow contact, pushes only after deeper drag and persists a non-overlapping layout', async ({ page }) => {
  await prepareCanvas(page);
  const neighbor = page.getByTestId('canvas-card-memo-seed-2');
  const moved = page.getByTestId('canvas-card-memo-seed-1');
  const geometry = () => neighbor.evaluate(el => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }));
  const header = await page.getByTestId('canvas-drag-memo-seed-1').boundingBox();
  expect(header).not.toBeNull();
  const x = header!.x + 12, y = header!.y + 12;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 16, y, { steps: 4 });
  await expect.poll(geometry).toEqual({ x: 280, y: 20 });
  await expect.poll(() => moved.evaluate(el => parseFloat(el.style.left))).toBeLessThan(40);
  await page.mouse.move(x + 64, y, { steps: 6 });
  await expect.poll(async () => (await geometry()).x).toBeGreaterThan(280);
  // Breaking through resistance stays latched for this gesture to avoid flicker.
  await page.mouse.move(x + 16, y, { steps: 4 });
  await expect.poll(async () => (await geometry()).x).toBeGreaterThan(280);
  await page.mouse.up();
  const finalGeometry = await geometry();
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    const ws = await defaultDexieDb.workspaces.get('ws-work');
    return ws.canvasItems.find((item: { memoId: string }) => item.memoId === 'memo-seed-2').x as number;
  })).toBe(finalGeometry.x);
  await page.reload();
  await expect.poll(geometry).toEqual(finalGeometry);
  const a = await moved.boundingBox(), b = await neighbor.boundingBox();
  expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x);
});

test('resists against viewport-fitted neighbors without overwriting their preferred wide layout', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await prepareCanvas(page, 900);
  const neighbor = page.getByTestId('canvas-card-memo-seed-2');
  const moving = page.getByTestId('canvas-card-memo-seed-1');
  const geometry = () => neighbor.evaluate(el => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }));
  const before = await geometry();
  const a = await moving.boundingBox(), b = await neighbor.boundingBox();
  const header = await page.getByTestId('canvas-drag-memo-seed-1').boundingBox();
  expect(a && b && header).toBeTruthy();
  const x = header!.x + 12, y = header!.y + 12;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + b!.x - (a!.x + a!.width) - 12 + 8, y, { steps: 8 });
  await expect.poll(geometry).toEqual(before);
  await page.mouse.up();
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect.poll(() => neighbor.evaluate(el => parseFloat(el.style.left))).toBe(900);
});

test('dragging a viewport-shrunk wide card never pushes a neighbor without visible deep contact', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await prepareCanvas(page, 932, 900);
  const header = await page.getByTestId('canvas-drag-memo-seed-1').boundingBox();
  expect(header).not.toBeNull();
  await page.mouse.move(header!.x + 12, header!.y + 12); await page.mouse.down();
  await page.mouse.move(header!.x + 52, header!.y + 12, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    const ws = await defaultDexieDb.workspaces.get('ws-work');
    return ws.canvasItems.find((i: { memoId: string }) => i.memoId === 'memo-seed-2').x as number;
  })).toBe(932);
});
