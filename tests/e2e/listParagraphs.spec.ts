import { expect, test, type Locator, type Page } from '@playwright/test';

async function prepareMemo(page: Page, contentMd = '') {
  await page.goto('/');
  await expect(page.getByTestId('desktop-shell')).toBeVisible();
  await page.evaluate(async (source) => {
    const path = '/src/infrastructure/persistence/dexieDb.ts';
    const { defaultDexieDb } = await import(path);
    await defaultDexieDb.memos.update('memo-seed-2', { contentMd: source, plainText: '' });
  }, contentMd);
  await page.reload();
  return page.getByTestId('memo-editor-memo-seed-2');
}

async function expectOutsideList(editor: Locator) {
  const paragraph = editor.locator(':scope > p').filter({ hasText: 'AI orchestration' });
  await expect(paragraph).toHaveText('AI orchestration');
  const left = await paragraph.evaluate((el) => el.getBoundingClientRect().left);
  const origin = await editor.evaluate((el) => el.getBoundingClientRect().left);
  expect(Math.abs(left - origin)).toBeLessThan(1);
}

async function checkRemountAndReload(page: Page) {
  await page.getByTestId('mode-canvas-btn').click();
  await expectOutsideList(page.getByTestId('memo-editor-canvas-memo-seed-2'));
  await page.getByTestId('mode-split-btn').click();
  await expect(page.getByTestId('memo-editor-memo-seed-2')).toBeVisible();
  await page.reload();
  await expectOutsideList(page.getByTestId('memo-editor-memo-seed-2'));
}

for (const [kind, prefix] of [['bullet', '- '], ['ordered', '10. '], ['task', '- [ ] ']]) {
  test(`${kind}: Backspace on a new list item exits without inheriting indentation`, async ({ page }) => {
    const editor = await prepareMemo(page);
    await editor.click();
    await page.keyboard.type('Workflow');
    await editor.press('Enter');
    await page.keyboard.type(`${prefix}Check process`);
    await expect(editor.locator('li')).toHaveCount(1);
    await editor.press('Enter');
    await editor.press('Backspace');
    await page.keyboard.type('AI orchestration');
    await expectOutsideList(editor);
    await expect(editor.locator('li')).toHaveCount(1);
    await expect(editor.locator('li')).toContainText('Check process');
    await checkRemountAndReload(page);
  });
}

test('Shift+Tab extracts a saved continuation paragraph without removing the preceding bullet', async ({ page }) => {
  const editor = await prepareMemo(page, 'Workflow\n\n- Check process\n\n  AI orchestration');
  await editor.getByText('AI orchestration', { exact: true }).click();
  await editor.press('Home');
  await editor.press('Shift+Tab');
  await expectOutsideList(editor);
  await expect(editor.locator('li')).toHaveText('Check process');
  await checkRemountAndReload(page);
});

test('Shift+Tab outdents a nested item one level without dropping siblings', async ({ page }) => {
  const editor = await prepareMemo(page, '- Parent\n  - Child\n  - Another');
  await editor.getByText('Another', { exact: true }).click();
  await editor.press('Home');
  await editor.press('Shift+Tab');
  await expect(editor.locator(':scope > ul > li')).toHaveCount(2);
  await expect(editor.locator(':scope > ul > li').last()).toHaveText('Another');
  await expect(editor.locator(':scope > ul > li').first().locator('ul li')).toHaveText('Child');
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas.locator(':scope > ul > li').last()).toHaveText('Another');
  await expect(canvas.locator(':scope > ul > li').first().locator('ul li')).toHaveText('Child');
});

for (const { kind, prefix, indent, container, nested } of [
  { kind: 'bullet', prefix: '- ', indent: '  ', container: ':scope > ul > li', nested: true },
  { kind: 'ordered', prefix: '10. ', indent: '    ', container: ':scope > ol > li', nested: true },
  { kind: 'task', prefix: '- [ ] ', indent: '  ', container: ':scope > ul > li > div', nested: false },
]) {
  test(`${kind}: paragraphs and supported nested content retain boundaries and order after saving`, async ({ page }) => {
    const source = `${prefix}Parent\n\n${indent}<p></p>\n\n${indent}First paragraph${nested ? `\n\n${indent}- Nested` : ''}\n\n${indent}Last paragraph`;
    const editor = await prepareMemo(page, source);
    await editor.getByText('Last paragraph', { exact: true }).click();
    await editor.press('End');
    await page.keyboard.type(' edited');
    const check = async (target: Locator) => {
      const item = target.locator(container);
      expect(await item.evaluate((el) => Array.from(el.children, (child) => child.tagName))).toEqual(nested ? ['P', 'P', 'P', 'UL', 'P'] : ['P', 'P', 'P', 'P']);
      await expect(item.locator(':scope > p')).toHaveText(['Parent', '', 'First paragraph', 'Last paragraph edited']);
      if (nested) await expect(item.locator(':scope > ul li')).toHaveText('Nested');
    };
    await check(editor);
    await page.getByTestId('mode-canvas-btn').click();
    await check(page.getByTestId('memo-editor-canvas-memo-seed-2'));
    await page.reload();
    await check(page.getByTestId('memo-editor-canvas-memo-seed-2'));
  });
}

test('a code block inside a two-digit numbered item keeps blank lines and following prose', async ({ page }) => {
  const source = '10. Parent\n\n    ```text\n    first\n\n\n    last\n    ```\n\n    Final paragraph';
  const editor = await prepareMemo(page, source);
  const code = await editor.locator('pre code').textContent();
  expect(code).toBe('first\n\n\nlast\n');
  await editor.getByText('Final paragraph', { exact: true }).click();
  await editor.press('End');
  await page.keyboard.type(' edited');
  await page.getByTestId('mode-canvas-btn').click();
  await expect(page.getByTestId('memo-editor-canvas-memo-seed-2')).toBeVisible();
  await page.reload();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas.locator(':scope > ol')).toHaveAttribute('start', '10');
  const item = canvas.locator(':scope > ol > li');
  expect(await item.evaluate((el) => Array.from(el.children, (child) => child.tagName))).toEqual(['P', 'PRE', 'P']);
  expect(await item.locator('pre code').textContent()).toBe(code);
  await expect(item.locator(':scope > p')).toHaveText(['Parent', 'Final paragraph edited']);
});

test('repeated Backspace after a list joins text instead of cycling between list and paragraph', async ({ page }) => {
  const editor = await prepareMemo(page, '- Earlier\n\nLater');
  await editor.getByText('Later', { exact: true }).click();
  await editor.press('Home');
  for (let i = 0; i < 3; i += 1) await editor.press('Backspace');
  await expect(editor.locator('li > p')).toHaveText('EarlierLater');
  await expect(editor.locator(':scope > p')).toHaveCount(0);
  await editor.press('Backspace');
  await expect(editor.locator('li > p')).toHaveText('EarlieLater');
});

test('Shift+Enter stays inside a list and ordinary Backspace still deletes text or a selection', async ({ page }) => {
  const editor = await prepareMemo(page);
  await editor.click();
  await page.keyboard.type('- First');
  await editor.press('Shift+Enter');
  await page.keyboard.type('Second');
  await editor.press('Backspace');
  await expect(editor.locator('li p')).toHaveText('FirstSecon');
  await expect(editor.locator('li br')).toHaveCount(1);
  await editor.press('Shift+Home');
  await editor.press('Backspace');
  await expect(editor.locator('li')).toHaveText('First');
  await expect(editor.locator(':scope > p')).toHaveCount(0);
});
