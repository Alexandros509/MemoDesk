import { expect, test } from '@playwright/test';

test('title/body arrow navigation respects IME and stays inside its memo', async ({ page }) => {
  await page.goto('/');
  const title=page.getByTestId('memo-title-memo-seed-1'), body=page.getByTestId('memo-editor-memo-seed-1');
  await body.focus(); await body.press('Control+Home'); await body.press('ArrowUp'); await expect(title).toBeFocused();
  await title.dispatchEvent('keydown',{key:'ArrowDown',isComposing:true}); await expect(title).toBeFocused();
  await title.press('ArrowDown'); await expect(body).toBeFocused();
  await body.press('Control+End'); await body.press('ArrowUp'); await expect(body).toBeFocused();
  await page.getByTestId('mode-canvas-btn').click();
  const card=page.getByTestId('canvas-card-memo-seed-1');
  const canvasTitle=card.locator('input[data-memo-title]');
  await canvasTitle.focus(); await canvasTitle.press('ArrowDown');
  await expect(page.getByTestId('memo-editor-canvas-memo-seed-1')).toBeFocused();
});

test('moves, shares and renames spaces without losing original notes', async ({ page }) => {
  await page.goto('/');
  const tile=page.getByTestId('memo-tile-memo-seed-1');
  await tile.getByRole('button',{name:'메모 이동·다른 공간에도 표시',exact:true}).click();
  await page.locator('.memo-actions-menu').getByRole('button',{name:'아이디어',exact:true}).click();
  await expect(page.getByTestId('ws-tab-ws-idea')).toHaveAttribute('aria-pressed','true');
  await page.getByTestId('ws-tab-ws-work').click();await expect(tile).toHaveCount(0);
  await page.getByTestId('ws-tab-ws-idea').click();
  await tile.getByRole('button',{name:'메모 이동·다른 공간에도 표시',exact:true}).click();
  await page.locator('.memo-actions-menu').getByText('다른 공간에도 표시',{exact:true}).click();
  await page.locator('.memo-actions-menu').getByRole('button',{name:'업무에도 표시',exact:true}).click();
  await page.getByTestId('ws-tab-ws-work').click();
  await page.getByTestId('memo-title-memo-seed-1').fill('공유된 하나의 원본');
  await page.getByTestId('ws-tab-ws-idea').click();await expect(page.getByTestId('memo-title-memo-seed-1')).toHaveValue('공유된 하나의 원본');
  // Desktop tabs omit per-tab meatball icons and open space management via right-click
  await expect(page.locator('.workspace-manage')).toHaveCount(0);
  await page.getByTestId('ws-tab-ws-idea').click({ button: 'right' });
  await page.getByRole('textbox',{name:'공간 이름',exact:true}).fill('새 아이디어');await page.getByRole('button',{name:'이름 저장',exact:true}).click();
  await expect(page.getByTestId('ws-tab-ws-idea')).toContainText('새 아이디어');
  await page.getByTestId('ws-tab-ws-idea').click({ button: 'right' });await page.getByRole('button',{name:'공간 삭제',exact:true}).click();
  await page.getByRole('button',{name:'공간만 삭제',exact:true}).click();
  await expect(page.getByTestId('ws-tab-ws-idea')).toHaveCount(0);
  await page.getByTestId('ws-tab-ws-work').click();await expect(tile).toBeVisible();
  await page.reload();await expect(page.getByTestId('memo-title-memo-seed-1')).toHaveValue('공유된 하나의 원본');
});

test('preserves canvas sizes, fits a narrow board, and restores arrangement after reload', async ({ page }) => {
  await page.goto('/');await page.getByTestId('mode-canvas-btn').click();
  const card=page.getByTestId('canvas-card-memo-seed-1');
  const geometry=()=>card.evaluate(el=>({x:el.style.left,y:el.style.top,w:el.style.width,h:el.style.height}));
  const handle=await page.getByTestId('canvas-resize-memo-seed-1').boundingBox();expect(handle).not.toBeNull();
  await page.mouse.move(handle!.x+3,handle!.y+3);await page.mouse.down();await page.mouse.move(handle!.x+83,handle!.y+43,{steps:5});await page.mouse.up();
  const before=await geometry();
  // Dragging card 1 onto card 2 and creating a new memo must never leave overlapping cards
  const drag1 = await page.getByTestId('canvas-drag-memo-seed-1').boundingBox();
  const card2Box = await page.getByTestId('canvas-card-memo-seed-2').boundingBox();
  expect(drag1 && card2Box).toBeTruthy();
  await page.mouse.move(drag1!.x + drag1!.width / 2, drag1!.y + drag1!.height / 2);
  await page.mouse.down();
  await page.mouse.move(card2Box!.x + 40, card2Box!.y + 20, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId('canvas-add-memo-btn').click();
  const hasOverlap = await page.getByTestId('freeform-canvas-board').evaluate((el) => {
    const rects = [...el.querySelectorAll<HTMLElement>('[data-testid^="canvas-card-"]')].map((n) => n.getBoundingClientRect());
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!, b = rects[j]!;
        if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) return true;
      }
    }
    return false;
  });
  expect(hasOverlap).toBe(false);
  const beforeArrange = await geometry();
  await page.getByTestId('canvas-auto-arrange-btn').click();
  await expect.poll(async()=>(await geometry()).w).toBe(before.w);
  await expect(page.getByText('메모 크기를 유지하고 자동 정리했습니다.',{exact:true})).toBeVisible();
  await page.reload();
  const undoBtn = page.getByRole('button',{name:'되돌리기',exact:true});
  // Hovering a bottom-toolbar button flips its tooltip above so it never clips off the bottom edge
  await undoBtn.hover();
  const tipBox = await page.getByRole('tooltip').boundingBox();
  expect(tipBox).not.toBeNull();
  expect(tipBox!.y + tipBox!.height).toBeLessThanOrEqual(800);
  await undoBtn.click();
  await expect.poll(geometry).toEqual(beforeArrange);
  await page.setViewportSize({width:800,height:800});await page.getByTestId('toggle-sidebar-btn').click();
  await expect.poll(async()=>page.getByTestId('freeform-canvas-board').evaluate(el=>{const bounds=el.getBoundingClientRect();return [...el.querySelectorAll<HTMLElement>('[data-testid^="canvas-card-"]')].every(n=>{const r=n.getBoundingClientRect();return r.left>=bounds.left-1&&r.right<=bounds.right+1;});})).toBe(true);
  await page.getByTestId('toggle-sidebar-btn').click();await page.setViewportSize({width:1280,height:800});await expect.poll(geometry).toEqual(beforeArrange);
});

test('keeps toolbar pills on one line, exposes help, and only applies accepted tag suggestions', async ({ page }) => {
  await page.setViewportSize({width:800,height:800});await page.goto('/');
  for(let i=0;i<3;i++)await page.getByRole('button',{name:'새 작업공간 추가',exact:true}).click();
  await page.getByTestId('ws-tab-ws-work').click();
  await expect.poll(async()=>page.getByTestId('desktop-toolbar').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const nowrap=await page.locator('.workspace-tab').evaluateAll(els=>els.every(el=>getComputedStyle(el).whiteSpace==='nowrap'));
  expect(nowrap).toBe(true);
  // Compact toolbar still preserves archive count badge (.toolbar-badge)
  await expect(page.locator('[data-testid="toggle-sidebar-btn"] .toolbar-badge')).toBeVisible();
  const toolbar=page.getByTestId('desktop-toolbar');
  await toolbar.evaluate(el=>el.style.width='400px');
  await expect(toolbar).toHaveAttribute('data-rows','two');
  await expect.poll(()=>toolbar.evaluate(el=>{
    const h=el.getBoundingClientRect(), t=el.querySelector('.desktop-tools')!.getBoundingClientRect();
    return t.top>=h.top && t.bottom<=h.bottom+1 && t.right<=h.right+1 && h.height<=90;
  })).toBe(true);
  await toolbar.evaluate(el=>el.style.width='');
  await page.getByRole('button',{name:'도움말·단축키·태그 설정',exact:true}).click();await expect(page.getByTestId('help-settings-dialog')).toBeVisible();
  await page.getByRole('button',{name:'닫기',exact:true}).click();
  await page.getByTestId('memo-title-memo-seed-1').fill('오후 미팅');const tile=page.getByTestId('memo-tile-memo-seed-1');
  await expect(tile.getByRole('button',{name:'+ #회의',exact:true})).toBeVisible();await expect(tile.getByRole('button',{name:'회의 태그 삭제',exact:true})).toHaveCount(0);
  // Dismissing a suggestion persists across further typing on the same memo
  await tile.getByRole('button',{name:'이번 추천 숨기기',exact:true}).click();
  await expect(tile.getByRole('button',{name:'+ #회의',exact:true})).toHaveCount(0);
  await page.getByTestId('memo-title-memo-seed-1').fill('오후 미팅 정리');
  await page.waitForTimeout(850);
  await expect(tile.getByRole('button',{name:'+ #회의',exact:true})).toHaveCount(0);
  // Switch to another memo (seed-2) and accept suggestion there
  await page.getByTestId('memo-title-memo-seed-2').fill('오후 미팅');
  const tile2=page.getByTestId('memo-tile-memo-seed-2');
  await expect(tile2.getByRole('button',{name:'+ #회의',exact:true})).toBeVisible();
  await tile2.getByRole('button',{name:'+ #회의',exact:true}).click();
  await expect(tile2.getByRole('button',{name:'회의 태그 삭제',exact:true})).toBeVisible();
  await tile.hover();await tile.getByRole('button',{name:'메모 배경색 변경',exact:true}).click();await page.getByRole('button',{name:'메모 색상 로즈',exact:true}).click();
  await expect(tile).toHaveAttribute('data-color','rose');await page.reload();await expect(tile).toHaveAttribute('data-color','rose');
});

test('mobile Done keeps failed edits open, retries saving, and returns from focus to the list', async ({ page }) => {
  await page.addInitScript(()=>{const original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args: Parameters<IDBObjectStore['put']>){if(this.name==='memos'&&(window as unknown as {failMemoWrites?:boolean}).failMemoWrites)throw new DOMException('disk full','QuotaExceededError');return original.apply(this,args);};});
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  // Mobile renders the meatball button only on the currently active workspace tab
  await expect(page.locator('.workspace-manage')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'업무 공간 관리',exact:true})).toBeVisible();
  await page.getByTestId('ws-tab-ws-idea').click();
  await expect(page.locator('.workspace-manage')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'아이디어 공간 관리',exact:true})).toBeVisible();
  await page.getByTestId('ws-tab-ws-work').click();
  await page.getByTestId('mobile-card-header-memo-seed-1').dblclick();await expect(page.getByTestId('mobile-focused-view')).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {failMemoWrites:boolean}).failMemoWrites=true;});
  const body=page.getByTestId('memo-editor-mobile-focus-memo-seed-1');await body.fill('마지막 한글 저장 확인');
  // Top-left "카드 목록" button also flushes and keeps edits open on disk failure
  await page.getByRole('button',{name:'카드 목록',exact:true}).click();
  await expect(page.getByTestId('mobile-focused-view')).toBeVisible();
  await expect(page.getByRole('alert').filter({hasText:'기기에 저장하지 못했습니다.'})).toBeVisible();
  await page.getByTestId('mobile-edit-done-btn').click();await expect(page.getByTestId('mobile-edit-done-btn')).toBeEnabled();await expect(page.getByTestId('mobile-focused-view')).toBeVisible();
  await page.evaluate(()=>{(window as unknown as {failMemoWrites:boolean}).failMemoWrites=false;});await page.getByTestId('mobile-edit-done-btn').click();
  await expect(page.getByTestId('mobile-focused-view')).toHaveCount(0);await page.reload();await expect(page.getByTestId('memo-editor-mobile-memo-seed-1')).toContainText('마지막 한글 저장 확인');
});

test('mobile title focus never writes the previously active memo body into another memo', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  const a=page.getByTestId('memo-editor-mobile-memo-seed-1'), b=page.getByTestId('memo-editor-mobile-memo-seed-2');
  const original=await b.innerText();await a.click();
  await page.locator('[data-testid="mobile-card-memo-seed-2"] input[data-memo-title]').fill('다른 메모 제목만 수정');
  await page.getByTestId('mobile-edit-done-btn').click();await expect(page.getByTestId('mobile-editor-toolbar')).toHaveCount(0);
  await expect.poll(()=>b.innerText()).toBe(original);await page.reload();await expect.poll(()=>b.innerText()).toBe(original);
});

test('a vertical resize in a narrow viewport preserves the preferred card width', async ({ page }) => {
  await page.goto('/');await page.getByTestId('mode-canvas-btn').click();
  const card = page.getByTestId('canvas-card-memo-seed-1');
  const corner = await page.getByTestId('canvas-resize-memo-seed-1').boundingBox();
  await page.mouse.move(corner!.x + 3, corner!.y + 3);await page.mouse.down();
  await page.mouse.move(corner!.x + 393, corner!.y + 3, { steps: 6 });await page.mouse.up();
  const preferred = await card.evaluate(el => el.style.width);
  await page.setViewportSize({ width: 800, height: 800 });
  await page.getByTestId('toggle-sidebar-btn').click();
  await expect.poll(() => card.evaluate(el => el.style.width)).not.toBe(preferred);
  await card.getByRole('separator', { name: '세로 크기 조절', exact: true }).scrollIntoViewIfNeeded();
  const edge = await card.getByRole('separator', { name: '세로 크기 조절', exact: true }).boundingBox();
  const oldHeight = await card.evaluate(el => el.style.height);
  await page.mouse.move(edge!.x + edge!.width / 2, edge!.y + 2);await page.mouse.down();
  await page.mouse.move(edge!.x + edge!.width / 2, edge!.y + 50, { steps: 5 });await page.mouse.up();
  await expect.poll(() => card.evaluate(el => el.style.height)).not.toBe(oldHeight);
  await page.getByTestId('toggle-sidebar-btn').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => card.evaluate(el => el.style.width)).toBe(preferred);
  await page.reload();await expect.poll(() => card.evaluate(el => el.style.width)).toBe(preferred);
});

test('the library move menu resets its source choice after a completed move', async ({ page }) => {
  await page.goto('/');
  const menu = page.locator('.memo-actions-menu');
  const tileMenu = page.getByTestId('memo-tile-memo-seed-1').getByRole('button', { name: '메모 이동·다른 공간에도 표시', exact: true });
  await tileMenu.click();await menu.getByText('다른 공간에도 표시', { exact: true }).click();
  await menu.getByRole('button', { name: '아이디어에도 표시', exact: true }).click();
  await page.getByTestId('ws-tab-ws-personal').click();
  await page.getByTestId('toggle-sidebar-btn').click();
  const libraryMenu = page.getByTestId('sidebar-item-memo-seed-1').getByRole('button', { name: '메모 이동·다른 공간에도 표시', exact: true });
  await libraryMenu.click();await menu.getByRole('combobox', { name: '출발 공간', exact: true }).selectOption('ws-work');
  await menu.getByRole('button', { name: '개인', exact: true }).click();
  await libraryMenu.click();
  await expect(menu.getByRole('button', { name: '업무', exact: true })).toBeEnabled();
  await expect(menu.getByRole('button', { name: '개인 · 출발 공간', exact: true })).toBeDisabled();
});

test('supports pin sections, color+tag filters, completed checklist folding, and Obsidian/Markdown export UI', async ({ page }) => {
  await page.goto('/');
  // 1. Seed memo 1 has a completed checkbox folded into the bottom drawer by default
  const doneToggle = page.getByTestId('completed-checklist-toggle-memo-seed-1');
  await expect(doneToggle).toBeVisible();
  await expect(doneToggle).toContainText('완료됨 (1)');
  await doneToggle.click();
  await expect(page.getByTestId('completed-checklist-memo-seed-1')).toContainText('MemoDesk 기획·아키텍처 확정');
  // Unchecking restores item back into the active editor and hides the empty drawer
  await page.getByTestId('completed-checklist-memo-seed-1').locator('input[type="checkbox"]').click();
  await expect(doneToggle).toHaveCount(0);
  await expect(page.getByTestId('memo-editor-memo-seed-1')).toContainText('MemoDesk 기획·아키텍처 확정');

  // 2. Pin memo-seed-2 and verify Pinned section + reload persistence + color/tag composite filter
  await page.getByTestId('toggle-sidebar-btn').click();
  await page.getByTestId('sidebar-pin-memo-seed-2').click();
  await expect(page.getByTestId('sidebar-pinned-section')).toContainText('고정됨 (1)');
  await page.reload();
  await page.getByTestId('toggle-sidebar-btn').click();
  await expect(page.getByTestId('sidebar-pinned-section')).toContainText('고정됨 (1)');

  await page.getByTestId('sidebar-filter-toggle').click();
  await page.getByTestId('filter-color-butter').click();
  await expect(page.getByTestId('sidebar-item-memo-seed-1')).toBeVisible();
  await expect(page.getByTestId('sidebar-item-memo-seed-2')).toHaveCount(0);
  await page.getByTestId('sidebar-filter-clear').click();
  await expect(page.getByTestId('sidebar-item-memo-seed-2')).toBeVisible();

  // 3. Obsidian & Markdown Export modal updates filename pattern preview and triggers ZIP export cleanly
  await page.getByTestId('open-obsidian-settings-btn').click();
  await expect(page.getByTestId('obsidian-settings-dialog')).toBeVisible();
  await page.getByTestId('obsidian-settings-dialog').getByRole('button', { name: '{YYMMDD} {title}', exact: true }).click();
  await expect(page.getByTestId('obsidian-preview-path')).toContainText('01.Fleeting/');
  await page.getByTestId('obsidian-zip-all-btn').click();
  await expect(page.getByTestId('toast-banner')).toContainText('Markdown ZIP 내보내기 완료');
  await page.getByTestId('obsidian-settings-dialog').getByRole('button', { name: '닫기', exact: true }).last().click();
});
