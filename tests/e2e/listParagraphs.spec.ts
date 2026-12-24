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

for (const previous of ['Earlier', '- Earlier']) {
  test(`Backspace removes an empty bullet and returns to "${previous}"`, async ({ page }) => {
    const editor = await prepareMemo(page);
    await editor.click();
    await page.keyboard.type(previous);
    await editor.press('Enter');
    if (previous === 'Earlier') await page.keyboard.type('- ');
    await expect(editor.locator('li').last()).toHaveText('');
    await editor.press('Backspace');
    await expect(editor.locator(':scope > p').last()).toHaveText('');
    await editor.press('Backspace');
    await expect(editor.locator('p')).toHaveText(['Earlier']);
    await editor.press('Backspace');
    await expect(editor.locator('p')).toHaveText(['Earlie']);
  });
}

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

test('plain text, padded marks and code delimiters survive two Markdown round trips', async ({ page }) => {
  await page.goto('/');
  const results = await page.evaluate(async () => {
    const path = '/src/presentation/components/editor/markdownCodec.ts';
    const { markdownToTipTapHtml, tipTapHtmlToMarkdown } = await import(path);
    return [
      '<p>    메모</p>', '<p>문자 &amp;copy; &amp;#65;</p>',
      '<p>일정 <strong>확인 </strong>필요</p>', '<p><em> 내용 </em></p>',
      '<p><s>취소 </s>완료</p>', '<p><code>a``b</code></p>',
      '<p><code> x </code></p>', '<p><code>`x`</code></p>',
      '<pre><code>abc\n```\n끝\n</code></pre>',
    ].map(source => {
      let html = source;
      for (let i = 0; i < 2; i++) html = markdownToTipTapHtml(tipTapHtmlToMarkdown(html));
      const root = new DOMParser().parseFromString(html, 'text/html').body;
      return { source, result: root.innerHTML.trim() };
    });
  });
  for (const { source, result } of results) expect.soft(result).toBe(source);
});

test('pasted indentation and entity text stay literal across a board switch and reload', async ({ page }) => {
  const editor = await prepareMemo(page);
  await editor.click();
  const text = '    메모 &copy;  끝';
  await editor.evaluate((el, value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  expect(await editor.locator('p').textContent()).toBe(text);
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas).toBeVisible();
  await page.reload();
  await expect(canvas.locator('pre')).toHaveCount(0);
  expect(await canvas.locator('p').textContent()).toBe(text);
});

test('Tab on first bullet stays in place, second nests and Shift+Tab restores it', async ({ page }) => {
  const editor = await prepareMemo(page, '- 첫째\n- 둘째');
  await editor.getByText('첫째').click();
  await editor.press('Tab');
  await expect(editor).toBeFocused();
  await expect(editor.locator(':scope > ul > li')).toHaveCount(2);
  await editor.getByText('둘째').click();
  await editor.press('Tab');
  await expect(editor.locator('li li')).toHaveText('둘째');
  await editor.press('Shift+Tab');
  await expect(editor.locator(':scope > ul > li')).toHaveText(['첫째', '둘째']);
});

test('Delete at a paragraph boundary joins, undo and redo restore the expected structure', async ({ page }) => {
  const editor = await prepareMemo(page, '앞\n\n뒤');
  await editor.getByText('앞').click();
  await editor.press('End');
  await editor.press('Delete');
  await expect(editor.locator('p')).toHaveText(['앞뒤']);
  await editor.press('Control+z');
  await expect(editor.locator('p')).toHaveText(['앞', '뒤']);
  await editor.press('Control+y');
  await expect(editor.locator('p')).toHaveText(['앞뒤']);
});

test('formatted clipboard selection keeps its spaces, link, inline code and paragraph boundary', async ({ page }) => {
  const editor = await prepareMemo(page);
  await editor.click();
  await editor.evaluate(el => {
    const data = new DataTransfer();
    data.setData('text/html', '<p>일정 <strong>확인 </strong>필요</p><p><code>a``b</code> <a href="https://example.org/a(b)">링크</a></p>');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const check = async (target: Locator) => {
    await expect(target.locator('p')).toHaveText(['일정 확인 필요', 'a``b 링크']);
    expect(await target.locator('strong').textContent()).toBe('확인 ');
    await expect(target.locator('code')).toHaveText('a``b');
    await expect(target.locator('a')).toHaveAttribute('href', 'https://example.org/a(b)');
  };
  await check(editor);
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas).toBeVisible();
  await page.reload();
  await check(canvas);
});

test('Korean selection from Home to End replaces only the active line and undo restores it', async ({ page }) => {
  const editor = await prepareMemo(page, '보존\n\n교체 대상');
  await editor.getByText('교체 대상').click();
  await editor.press('Home');
  await editor.press('Shift+End');
  await page.keyboard.insertText('완료');
  await expect(editor.locator('p')).toHaveText(['보존', '완료']);
  await editor.press('Control+z');
  await expect(editor.locator('p')).toHaveText(['보존', '교체 대상']);
});

test('IME composition keeps the caret in the body and commits the final Korean syllable', async ({ page }) => {
  const editor = await prepareMemo(page);
  await editor.click();
  const client = await page.context().newCDPSession(page);
  await client.send('Input.imeSetComposition', { text: '하', selectionStart: 1, selectionEnd: 1 });
  await editor.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowUp', bubbles: true, cancelable: true, isComposing: true,
  })));
  await expect(editor).toBeFocused();
  await client.send('Input.insertText', { text: '한' });
  await expect(editor).toHaveText('한');
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas).toBeVisible();
  await page.reload();
  await expect(canvas).toHaveText('한');
});

test('cut then paste restores multiple paragraphs and their formatting without using the OS clipboard', async ({ page }) => {
  const editor = await prepareMemo(page, '**첫 문단**\n\n둘째 문단');
  await editor.click();
  await editor.press('Control+a');
  const result = await editor.evaluate(el => {
    const clipboardData = new DataTransfer();
    const dispatch = (name: string) => el.dispatchEvent(new ClipboardEvent(name, {
      clipboardData, bubbles: true, cancelable: true,
    }));
    dispatch('cut');
    const empty = el.textContent === '';
    const copied = clipboardData.getData('text/plain');
    dispatch('paste');
    return { empty, copied };
  });
  expect(result.empty).toBe(true);
  expect(result.copied).toContain('둘째 문단');
  await expect(editor.locator('p')).toHaveText(['첫 문단', '둘째 문단']);
  await expect(editor.locator('strong')).toHaveText('첫 문단');
  await editor.press('Control+a');
  await editor.press('Control+i');
  await expect(editor.locator('em')).toHaveCount(2);
  await page.getByTestId('mode-canvas-btn').click();
  const canvas = page.getByTestId('memo-editor-canvas-memo-seed-2');
  await expect(canvas).toBeVisible();
  await page.reload();
  await expect(canvas.locator('em')).toHaveCount(2);
  await expect(canvas.locator('strong')).toHaveText('첫 문단');
});
