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

    // Switch theme to paper first and verify .paper-grain uses static PNG (no SVG feTurbulence filter)
    await page.getByTestId('style-popover-btn').click();
    await page.getByTestId('theme-btn-paper').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
    const paperGrain = page.locator('.paper-grain');
    await expect(paperGrain).toHaveCount(1);
    const grainBg = await paperGrain.evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(grainBg).not.toContain('feTurbulence');
    expect(grainBg).toMatch(/\.png|image\/png/i);

    // Switch theme to dark via Style Popover -> .paper-grain unmounts cleanly
    await page.getByTestId('theme-btn-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.paper-grain')).toHaveCount(0);
    // Individual memo tint attribute remains preserved
    await expect(butterTile).toHaveAttribute('data-color', 'butter');

    // Low-memory attribute must disable header backdrop-filter blur in compiled CSS
    const blurWhenLowMem = await page.evaluate(() => {
      document.documentElement.setAttribute('data-low-memory', 'true');
      const val = getComputedStyle(document.querySelector('header')!).backdropFilter;
      document.documentElement.removeAttribute('data-low-memory');
      return val;
    });
    expect(blurWhenLowMem).toBe('none');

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

  test('Ctrl+Shift+S triggers sync without toggling strikethrough, and rich Markdown round-trips across reload', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // Production Command Palette must not expose the removed conflict-simulation preview item
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette')).toBeVisible();
    await expect(page.getByTestId('command-palette')).not.toContainText('동기화 충돌 해결 UI 테스트');
    await page.keyboard.press('Escape');

    // Focusing editor + pressing Ctrl+Shift+S opens Sync without applying <s>/<del> strikethrough
    const editor = page.getByTestId('memo-editor-memo-seed-1');
    await editor.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+Shift+S');
    await expect(page.getByTestId('sync-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(editor.locator('s, del')).toHaveCount(0);

    // Rich Markdown round-trip (strikethrough, hr, multi-paragraph blockquote, nested list) survives reload
    await editor.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('~~취소선~~ 일반');
    await page.keyboard.press('Enter');
    await page.keyboard.type('---');
    await page.keyboard.type('> quote one');
    await page.keyboard.press('Enter');
    await page.keyboard.type('quote two');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- 상위 항목');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('하위 항목');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    // Literal special characters (`2*3*4` and `# 일반텍스트` pasted as plain text) must NOT become italic/heading
    await page.keyboard.type('2*3*4 계산식');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('# 제목아닌문단');

    await page.waitForTimeout(300);
    await page.reload();

    const reloadedEditor = page.getByTestId('memo-editor-memo-seed-1');
    await expect(reloadedEditor.locator('s, del')).toContainText('취소선');
    await expect(reloadedEditor.locator('hr')).toHaveCount(1);
    await expect(reloadedEditor.locator('blockquote p')).toHaveCount(2);
    await expect(reloadedEditor.locator('blockquote p').nth(0)).toHaveText('quote one');
    await expect(reloadedEditor.locator('blockquote p').nth(1)).toHaveText('quote two');
    await expect(reloadedEditor.locator('ul ul li')).toContainText('하위 항목');
    await expect(reloadedEditor.locator('em')).toHaveCount(0);
    await expect(reloadedEditor.locator('h1')).toHaveCount(0);
    await expect(reloadedEditor).toContainText('2*3*4 계산식');
    await expect(reloadedEditor).toContainText('# 제목아닌문단');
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

  test('prunes multiple empty split slots in 1 click and supports Trash bulk blank purge, select restore, and confirmed empty-all', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // Trash 2 seed memos to create 2 empty slots in the 1+2 layout
    const tile2 = page.getByTestId('memo-tile-memo-seed-2');
    await tile2.hover();
    await page.getByTestId('trash-tile-memo-seed-2').click();

    const tile3 = page.getByTestId('memo-tile-memo-seed-3');
    await tile3.hover();
    await page.getByTestId('trash-tile-memo-seed-3').click();

    // Auto-appearing top-bar button prunes both empty slots at once
    const pruneBtn = page.getByTestId('prune-empty-slots-btn');
    await expect(pruneBtn).toBeVisible();
    await expect(pruneBtn).toContainText('빈 칸 정리 (2)');
    await pruneBtn.click();
    await expect(page.locator('[data-testid^="empty-slot-"]')).toHaveCount(0);
    await expect(pruneBtn).toHaveCount(0);

    // Create a memo, type then clear it so it safely enters Trash as a blank memo
    const tile1 = page.getByTestId('memo-tile-memo-seed-1');
    await tile1.hover();
    await tile1.getByRole('button', { name: '오른쪽으로 세로 분할' }).click();
    const blankTile = page
      .locator('[data-testid^="memo-tile-"]:not([data-testid*="memo-seed-"])')
      .first();
    await expect(blankTile).toBeVisible();
    const blankEditor = blankTile.locator('[data-testid^="memo-editor-"]');
    await blankEditor.click();
    await page.keyboard.type('임시');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await blankTile.hover();
    await blankTile.locator('[data-testid^="trash-tile-"]').click();

    // Open Trash tab: blank trashed memo + 2 seed memos are present
    await page.getByTestId('toggle-sidebar-btn').click();
    await page.getByTestId('sidebar-tab-trash').click();

    // 1. 1-click purge blank memos in Trash
    const purgeBlankBtn = page.getByTestId('trash-purge-blank-btn');
    await expect(purgeBlankBtn).toBeVisible();
    await expect(purgeBlankBtn).toContainText('(1)');
    await purgeBlankBtn.click();
    await expect(purgeBlankBtn).toHaveCount(0);
    await expect(page.getByTestId('sidebar-item-memo-seed-2')).toBeVisible();
    await expect(page.getByTestId('sidebar-item-memo-seed-3')).toBeVisible();

    // 2. Multi-select mode -> restore memo-seed-2
    await page.getByTestId('trash-select-mode-btn').click();
    await expect(page.getByTestId('trash-select-bar')).toBeVisible();
    await page.getByTestId('trash-checkbox-memo-seed-2').click();
    await page.getByTestId('trash-bulk-restore-btn').click();
    await expect(page.getByTestId('memo-tile-memo-seed-2')).toBeVisible();

    // 3. Empty all Trash -> requires explicit Confirmation Dialog first
    await page.getByTestId('trash-empty-all-btn').click();
    await expect(page.getByTestId('bulk-delete-dialog')).toBeVisible();
    await page.getByTestId('confirm-bulk-delete').click();
    await expect(page.getByTestId('bulk-delete-dialog')).toHaveCount(0);
    await expect(page.getByTestId('sidebar-item-memo-seed-3')).toHaveCount(0);
  });

  test('opens archived memos while preserving archived status, and supports direct card archive with Undo + unarchive', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // 1. Open sidebar -> '보관됨' tab -> click archived seed memo (memo-seed-7)
    await page.getByTestId('toggle-sidebar-btn').click();
    await page.getByTestId('sidebar-tab-archived').click();
    const archivedItem = page.getByTestId('sidebar-item-memo-seed-7');
    await expect(archivedItem).toBeVisible();
    await archivedItem.click();

    // Opens in board with '보관됨' badge AND stays in '보관됨' tab with '열림' badge
    const archivedTile = page.getByTestId('memo-tile-memo-seed-7');
    await expect(archivedTile).toBeVisible();
    await expect(page.getByTestId('archived-badge-memo-seed-7')).toBeVisible();
    await expect(page.getByTestId('sidebar-open-badge-memo-seed-7')).toBeVisible();

    // 2. Edit open archived memo and close via '×' -> stays in '보관됨' tab (not popped out to '전체')
    const archivedEditor = archivedTile.getByTestId('memo-editor-memo-seed-7');
    await archivedEditor.click();
    await page.keyboard.type(' (확인 완료)');
    await archivedTile.hover();
    await page.getByTestId('close-tile-memo-seed-7').click();
    await expect(archivedTile).toHaveCount(0);
    await expect(page.getByTestId('sidebar-item-memo-seed-7')).toBeVisible();
    await expect(page.getByTestId('sidebar-open-badge-memo-seed-7')).toHaveCount(0);

    // 3. Re-open from '보관됨' and click direct '보관 해제' on the card -> stays open on board & moves to '전체'
    await page.getByTestId('sidebar-item-memo-seed-7').click();
    await expect(archivedTile).toBeVisible();
    await archivedTile.hover();
    await page.getByTestId('archive-tile-memo-seed-7').click();
    await expect(archivedTile).toBeVisible();
    await expect(page.getByTestId('archived-badge-memo-seed-7')).toHaveCount(0);
    await expect(page.getByTestId('sidebar-item-memo-seed-7')).toHaveCount(0);
    await page.getByTestId('sidebar-tab-all').click();
    await expect(page.getByTestId('sidebar-item-memo-seed-7')).toBeVisible();

    // 4. Click direct '보관처리' on an active tile -> closes & moves to '보관됨' with Undo toast
    const tile2 = page.getByTestId('memo-tile-memo-seed-2');
    await tile2.hover();
    await page.getByTestId('archive-tile-memo-seed-2').click();
    await expect(tile2).toHaveCount(0);
    const undoBtn = page.getByTestId('toast-undo-btn');
    await expect(undoBtn).toBeVisible();

    // Click Undo -> restores card to board and back to '전체'
    await undoBtn.click();
    await expect(page.getByTestId('memo-tile-memo-seed-2')).toBeVisible();
    await expect(page.getByTestId('sidebar-item-memo-seed-2')).toBeVisible();
  });
});
