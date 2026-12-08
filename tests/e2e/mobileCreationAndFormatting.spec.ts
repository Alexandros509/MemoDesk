import { expect, test, type Page } from '@playwright/test';

function focusedEditor(page: Page) {
  return page.getByTestId('mobile-focused-view').locator('[data-testid^="memo-editor-mobile-focus-"]');
}

test('a new mobile memo opens directly and bottom strikethrough preserves selection and saves', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '새 메모 메뉴 열기', exact: true }).click();
  await page.getByRole('button', { name: '새 메모 바로 쓰기', exact: true }).click();
  const editor = focusedEditor(page);
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  await expect(editor).toBeEmpty();
  const id = (await editor.getAttribute('data-testid'))!.replace('memo-editor-mobile-focus-', '');
  await page.keyboard.type('strike text');
  await editor.press('Control+A');
  const strike = page.getByTestId('mobile-editor-toolbar').getByRole('button', { name: '취소선', exact: true });
  await strike.click();
  await expect(strike).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.locator('s, del')).toHaveText('strike text');
  await editor.press('ArrowRight');
  await strike.click();
  await expect(strike).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.type(' plain text');
  await expect(editor.locator('s, del')).toHaveText('strike text');
  await expect(page.getByTestId('mobile-editor-toolbar')).toBeInViewport();
  expect(await page.getByTestId('mobile-editor-toolbar').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByTestId('mobile-edit-done-btn').click();
  await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);
  await page.reload();
  const inline = page.getByTestId(`memo-editor-mobile-${id}`);
  await expect(inline.locator('s, del')).toHaveText('strike text');
  await expect(inline).toContainText('plain text');
  await inline.focus(); await inline.press('Control+A');
  await strike.click();
  await expect(strike).toHaveAttribute('aria-pressed', 'true');
  await strike.click();
  await expect(strike).toHaveAttribute('aria-pressed', 'false');
  await expect(inline.locator('s, del')).toHaveCount(0);
  await page.getByTestId('mobile-edit-done-btn').click();
  await page.reload();
  await expect(inline).toContainText('strike text plain text');
  await expect(inline.locator('s, del')).toHaveCount(0);
});

test('mobile checklist and empty-workspace creation open the created memo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await page.getByRole('button', { name: '새 메모 메뉴 열기', exact: true }).click();
  await page.getByRole('button', { name: '체크리스트 메모', exact: true }).click();
  await expect(focusedEditor(page).getByRole('checkbox')).toHaveCount(1);
  await expect(focusedEditor(page)).toBeFocused();
  await page.keyboard.type('새 할 일');
  await page.getByTestId('mobile-edit-done-btn').click();
  await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);
  await page.getByRole('button', { name: '새 작업공간 추가', exact: true }).click();
  await expect(page.getByText('이 작업공간에 열린 메모가 없습니다.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '새 메모 바로 쓰기', exact: true }).click();
  await expect(focusedEditor(page)).toBeVisible();
  await expect(focusedEditor(page)).toBeEmpty();
  await expect(focusedEditor(page)).toBeFocused();
});

test('mobile library and command-palette creation open different new memos', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await page.getByRole('button', { name: '보관함 서랍 열기', exact: true }).click();
  await page.getByRole('button', { name: '새 메모', exact: true }).click();
  await expect(focusedEditor(page)).toBeVisible();
  await expect(page.getByRole('button', { name: '새 메모', exact: true })).toHaveCount(0);
  const previous = await focusedEditor(page).getAttribute('data-testid');
  await page.keyboard.type('보관함에서 만든 메모');
  await page.getByTestId('mobile-edit-done-btn').click();
  await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);
  await page.keyboard.press('Control+k');
  await page.getByTestId('command-palette').getByRole('option', { name: '새 메모 즉시 작성', exact: true }).click();
  await expect(focusedEditor(page)).toBeVisible();
  await expect(focusedEditor(page)).toBeEmpty();
  expect(await focusedEditor(page).getAttribute('data-testid')).not.toBe(previous);
  await expect(focusedEditor(page)).toBeFocused();
});
