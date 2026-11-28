import { expect, test } from '@playwright/test';

test.describe('MemoDesk Phase 1 E2E Acceptance Suite', () => {
  test('one-click direct editing persists across reload in IndexedDB', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    const editor = page.getByTestId('memo-editor-memo-seed-1');
    await expect(editor).toBeVisible();

    // Single click directly focuses editable content (zero 2-click entry gate)
    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' E2E_DIRECT_EDIT_OK');
    await expect(editor).toContainText('E2E_DIRECT_EDIT_OK');

    // Wait briefly for IndexedDB write and reload app
    await page.waitForTimeout(250);
    await page.reload();
    await expect(page.getByTestId('memo-editor-memo-seed-1')).toContainText('E2E_DIRECT_EDIT_OK');
  });

  test('closing memo from board preserves it in archive and allows reopening', async ({ page }) => {
    await page.goto('/');
    const tile = page.getByTestId('memo-tile-memo-seed-3');
    await expect(tile).toBeVisible();

    await tile.hover();
    await page.getByTestId('close-tile-memo-seed-3').click();
    await expect(page.getByTestId('memo-tile-memo-seed-3')).toHaveCount(0);

    // Open archive sidebar and confirm memo is still intact
    await page.getByTestId('toggle-sidebar-btn').click();
    const sidebarItem = page.getByTestId('sidebar-item-memo-seed-3');
    await expect(sidebarItem).toBeVisible();

    // Clicking sidebar item reopens it on board
    await sidebarItem.click();
    await expect(page.getByTestId('memo-tile-memo-seed-3')).toBeVisible();
  });

  test('trashing memo survives reload and restores cleanly from Trash', async ({ page }) => {
    await page.goto('/');
    const tile = page.getByTestId('memo-tile-memo-seed-2');
    await expect(tile).toBeVisible();

    await tile.hover();
    await page.getByTestId('trash-tile-memo-seed-2').click();
    await expect(page.getByTestId('memo-tile-memo-seed-2')).toHaveCount(0);
    await expect(page.getByTestId('toast-undo-btn')).toBeVisible();

    // Reload app to verify Trash persistence
    await page.waitForTimeout(250);
    await page.reload();

    await page.getByTestId('toggle-sidebar-btn').click();
    await page.getByTestId('sidebar-tab-trash').click();
    await expect(page.getByTestId('sidebar-item-memo-seed-2')).toBeVisible();

    // Restore from Trash brings memo back onto the board
    await page.getByTestId('restore-memo-memo-seed-2').click();
    await expect(page.getByTestId('memo-tile-memo-seed-2')).toBeVisible();
  });

  test('theme switch preserves individual memo card colors and Ctrl+K opens Command Palette', async ({
    page,
  }) => {
    await page.goto('/');
    const butterTile = page.getByTestId('memo-tile-memo-seed-1');
    await expect(butterTile).toHaveAttribute('data-color', 'butter');

    // Switch theme to dark via Style Popover
    await page.getByTestId('style-popover-btn').click();
    await page.getByTestId('theme-btn-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // Individual memo tint attribute remains preserved
    await expect(butterTile).toHaveAttribute('data-color', 'butter');

    // Ctrl+K opens Command Palette
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('command-palette')).toHaveCount(0);
  });

  test('mobile viewport renders Material 3 shell with keyboard toolbar, double-tap focus, and sync settings', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await expect(page.getByTestId('mobile-m3-shell')).toBeVisible();

    const header = page.getByTestId('mobile-card-header-memo-seed-1');
    await expect(header).toBeVisible();
    await expect(header).not.toContainText('탭해 바로 수정');

    const editor = page.getByTestId('memo-editor-mobile-memo-seed-1');
    await expect(editor).toBeVisible();
    await editor.click();

    // Typing inline reveals slim keyboard formatting toolbar and keeps card header visible
    await expect(page.getByTestId('mobile-editor-toolbar')).toBeVisible();
    await expect(header).toBeVisible();

    // Tapping Done restores top chrome & sync button
    await page.getByTestId('mobile-edit-done-btn').click();
    await expect(page.getByTestId('mobile-editor-toolbar')).toHaveCount(0);
    await expect(page.getByTestId('mobile-sync-btn')).toBeVisible();

    // Double-clicking card header enters focused full-screen view
    await header.dblclick();
    await expect(page.getByTestId('mobile-focused-view')).toBeVisible();
    await page.getByRole('button', { name: '카드 목록' }).click();
    await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);

    // Sync modal exposes per-device SyncPolicy & mobile autoFocusOnTap toggle
    await page.getByTestId('mobile-sync-btn').click();
    await expect(page.getByTestId('sync-policy-section')).toBeVisible();
    await expect(page.getByTestId('mobile-prefs-section')).toBeVisible();
  });

  test('split tiling gutter drags smoothly without overlapping tiles', async ({ page }) => {
    await page.goto('/');
    const leftTile = page.getByTestId('memo-tile-memo-seed-1');
    const rightTile = page.getByTestId('memo-tile-memo-seed-2');
    const gutter = page.locator('[role="separator"][aria-orientation="vertical"]').first();

    const beforeLeft = await leftTile.boundingBox();
    const beforeRight = await rightTile.boundingBox();
    const gutterBox = await gutter.boundingBox();
    expect(beforeLeft).not.toBeNull();
    expect(beforeRight).not.toBeNull();
    expect(gutterBox).not.toBeNull();
    if (!beforeLeft || !beforeRight || !gutterBox) return;

    // Verify zero horizontal overlap before drag
    expect(beforeLeft.x + beforeLeft.width).toBeLessThanOrEqual(beforeRight.x + 1);

    await page.mouse.move(gutterBox.x + gutterBox.width / 2, gutterBox.y + gutterBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(gutterBox.x + 140, gutterBox.y + gutterBox.height / 2, { steps: 6 });
    await page.mouse.up();

    const afterLeft = await leftTile.boundingBox();
    const afterRight = await rightTile.boundingBox();
    expect(afterLeft).not.toBeNull();
    expect(afterRight).not.toBeNull();
    if (!afterLeft || !afterRight) return;

    expect(afterLeft.width).toBeGreaterThan(beforeLeft.width + 60);
    expect(afterLeft.x + afterLeft.width).toBeLessThanOrEqual(afterRight.x + 1);
  });

  test('sync settings modal validates and saves Firebase config snippet across reload', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('sync-status-btn').click();
    await expect(page.getByTestId('sync-modal')).toBeVisible();

    // Invalid config shows validation error
    await page.getByTestId('firebase-config-input').fill('{ "projectId": "incomplete" }');
    await page.getByTestId('save-firebase-config-btn').click();
    await expect(page.getByTestId('auth-error-banner')).toBeVisible();

    // Pasting a valid Firebase Console JS snippet saves and reveals Google Sign-In button
    await page.getByTestId('firebase-config-input').fill(`
      const firebaseConfig = {
        apiKey: "AIzaSyExampleKeyForE2ETest123456",
        authDomain: "memodesk-e2e.firebaseapp.com",
        projectId: "memodesk-e2e",
        appId: "1:123456:web:abcdef123456"
      };
    `);
    await page.getByTestId('save-firebase-config-btn').click();
    await expect(page.getByTestId('google-signin-btn')).toBeVisible();

    // Reload and confirm Firebase project stays configured
    await page.reload();
    await page.getByTestId('sync-status-btn').click();
    await expect(page.getByTestId('google-signin-btn')).toBeVisible();
    await expect(page.getByTestId('sync-modal')).toContainText('memodesk-e2e');
  });

  test('conflict resolution dialog keeps both versions when choosing duplicate copy', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();

    await page.getByText('동기화 충돌 해결 UI 테스트').click();
    await expect(page.getByTestId('conflict-dialog')).toBeVisible();
    await expect(page.getByTestId('conflict-dialog')).toContainText('Android 휴대폰에서 오프라인 추가된 항목');

    await page.getByRole('button', { name: '둘 다 남기기 (사본 생성)' }).click();
    await expect(page.getByTestId('conflict-dialog')).toHaveCount(0);

    // Open archive sidebar and confirm conflict copy was created
    await page.getByTestId('toggle-sidebar-btn').click();
    await expect(page.getByTestId('archive-sidebar')).toContainText('(충돌 사본)');
  });

  test('freeform variable-size board allows independent card resize and persists across reload', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // Switch active workspace to Freeform Variable-Size Board
    await page.getByTestId('mode-canvas-btn').click();
    await expect(page.getByTestId('freeform-canvas-board')).toBeVisible();

    const card1 = page.getByTestId('canvas-card-memo-seed-1');
    const card2 = page.getByTestId('canvas-card-memo-seed-2');
    await expect(card1).toBeVisible();
    await expect(card2).toBeVisible();

    const beforeCard1 = await card1.boundingBox();
    const beforeCard2 = await card2.boundingBox();
    const resizeHandle = page.getByTestId('canvas-resize-memo-seed-1');
    const handleBox = await resizeHandle.boundingBox();
    expect(beforeCard1 && beforeCard2 && handleBox).toBeTruthy();
    if (!beforeCard1 || !beforeCard2 || !handleBox) return;

    // Independently resize card 1 larger (width + height)
    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox.x + 120, handleBox.y + 96, { steps: 6 });
    await page.mouse.up();

    const afterCard1 = await card1.boundingBox();
    const afterCard2 = await card2.boundingBox();
    expect(afterCard1 && afterCard2).toBeTruthy();
    if (!afterCard1 || !afterCard2) return;

    expect(afterCard1.width).toBeGreaterThan(beforeCard1.width + 80);
    expect(afterCard1.height).toBeGreaterThan(beforeCard1.height + 60);
    // Card 2 keeps its independent size untouched
    expect(Math.abs(afterCard2.width - beforeCard2.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(afterCard2.height - beforeCard2.height)).toBeLessThanOrEqual(2);

    // Reload and verify freeform mode + custom card size persisted in IndexedDB
    await page.waitForTimeout(250);
    await page.reload();
    await expect(page.getByTestId('freeform-canvas-board')).toBeVisible();
    const reloadedCard1 = await page.getByTestId('canvas-card-memo-seed-1').boundingBox();
    expect(reloadedCard1).not.toBeNull();
    if (!reloadedCard1) return;
    expect(reloadedCard1.width).toBeGreaterThan(beforeCard1.width + 80);
  });

  test('empty split slot can be collapsed in 1 click and pristine empty memos auto-purge on close', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // Trashing memo-seed-2 leaves an empty slot that can be collapsed in 1 click
    const tile2 = page.getByTestId('memo-tile-memo-seed-2');
    await tile2.hover();
    await page.getByTestId('trash-tile-memo-seed-2').click();

    const collapseBtn = page.locator('[data-testid^="collapse-empty-slot-"]').first();
    await expect(collapseBtn).toBeVisible();
    await collapseBtn.click();
    await expect(page.locator('[data-testid^="empty-slot-"]')).toHaveCount(0);

    // Split to create a pristine empty memo, then close it -> purged without lingering "제목 없음" in Archive
    const tile1 = page.getByTestId('memo-tile-memo-seed-1');
    await tile1.hover();
    await tile1.getByRole('button', { name: '오른쪽으로 세로 분할' }).click();

    const newTile = page
      .locator('[data-testid^="memo-tile-"]:not([data-testid*="memo-seed-"])')
      .first();
    await expect(newTile).toBeVisible();
    await newTile.hover();
    await newTile.locator('[data-testid^="close-tile-"]').click();
    await expect(newTile).toHaveCount(0);

    await page.getByTestId('toggle-sidebar-btn').click();
    await expect(page.getByTestId('archive-sidebar')).not.toContainText('제목 없음');
  });
});
