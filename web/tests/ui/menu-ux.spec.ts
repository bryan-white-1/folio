import { test, expect, type Page } from '@playwright/test';

async function start(page: Page, lang = 'ko') {
  await page.addInitScript(() => {
    const bridge = new EventTarget();
    const packets: any[] = [];
    (window as any).chrome.webview = Object.assign(bridge, {
      postMessage: (packet: any) => packets.push(packet),
      emit: (data: object) => bridge.dispatchEvent(new MessageEvent('message', { data })),
      packets,
    });
  });
  await page.goto('/?native=1&lang=' + lang);
  await page.waitForFunction(() => !!window.folio);
}

async function load(page: Page, kind = 'markdown', width = 260, saved = true) {
  await page.evaluate(async ({kind, width, saved}) => {
    const name = { image: 'art.png', text: 'notes.txt', markdown: 'plan.md' }[kind]!;
    const path = saved ? 'C:/docs/' + name : '';
    const tab = { kind, name, id: kind, path };
    await window.folio.receive({type:'load', documentId:kind, kind, name,
      text:'**bold** and *italic* and ~~strike~~\n\n| A | B |\n| --- | --- |\n| one | two |\n',
      previewUrl:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=' });
    (window as any).chrome.webview.emit({type:'hostState', documentId:kind, ...tab, tabs:[tab],
      preferences:{ SidebarWidth:width, RecentFiles:['C:/docs/plan.md', 'C:/docs/notes.txt'] }});
  }, {kind, width, saved});
}

for (const lang of ['ko', 'en']) {
  test('menu navigation skips unavailable commands and wraps in both directions · ' + lang, async ({page}) => {
    await start(page, lang);
    await page.setViewportSize({width:850, height:440});
    for (const kind of ['markdown', 'text', 'image']) {
      await load(page, kind);
      const trigger = page.locator('#host-more');
      await trigger.press('ArrowDown');
      const menu = page.locator('#host-menu');
      const items = menu.locator('button:visible:enabled');
      expect(await items.count()).toBe(kind === 'markdown' ? 14 : kind === 'text' ? 10 : 9);
      if (lang === 'en') expect(await menu.innerText()).not.toMatch(/[가-힣]/);
      for (const item of await items.all()) {
        await expect(item).toBeFocused();
        await page.keyboard.press('ArrowDown');
      }
      await expect(items.first()).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(items.last()).toBeFocused();
      await expect(items.last()).toBeInViewport();
      await page.keyboard.press('Home');
      await expect(items.first()).toBeFocused();
      await page.keyboard.press('End');
      await expect(items.last()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
    const controls = page.locator('#image-preview .preview-controls');
    await expect(controls).toBeVisible();
    expect((await controls.boundingBox())!.y).toBe(48);
    await page.locator('.document-tab.active .tab-select').click();
    await expect(page.locator('.host-dialog textarea')).toHaveValue('C:/docs/art.png');
  });
}

test('update notification, progress, verified installer and automatic check setting', async ({page}) => {
  await start(page, 'en');
  await load(page);
  const emit = (state: string, extra: object = {}) => page.evaluate(({state, extra}) =>
    (window as any).chrome.webview.emit({type:'hostUpdate', state, current:'0.2.20', latest:'0.2.21',
      size:5242880, installed:true, ...extra}), {state, extra});
  const last = () => page.evaluate(() => (window as any).chrome.webview.packets.at(-1));
  await emit('available', {automatic:true});
  await expect(page.locator('#host-more')).toHaveClass(/update-pending/);
  const modal = page.locator('.host-update');
  await expect(modal).toHaveCount(0);
  await page.locator('#host-more').click();
  await page.getByRole('menuitem',{name:/Check for updates/}).click();
  expect(await last()).toEqual({type:'command', name:'checkUpdates'});
  await emit('checking', {latest:''});
  await emit('available');
  await expect(modal).toContainText('0.2.20 → 0.2.21');
  await modal.getByText('Download installer').click();
  expect(await last()).toEqual({type:'command', name:'downloadUpdate'});
  await emit('downloading', {received:2621440});
  await expect(modal).toContainText('50%');
  await modal.getByText('Close').click();
  await expect(modal).toHaveCount(0);
  await emit('ready');
  await expect(modal).toHaveCount(0);
  await page.locator('#host-more').click();
  await page.getByRole('menuitem',{name:/Check for updates/}).click();
  await emit('ready');
  await expect(modal).toContainText('run the selected MSI');
  await expect(modal.getByText('Update and restart')).toHaveCount(0);
  await emit('available', {installed:false});
  await expect(modal.getByText('Download portable ZIP')).toBeVisible();
  await emit('ready', {trusted:true});
  await modal.getByRole('button', {name:'Update and restart'}).click();
  expect(await last()).toEqual({type:'command', name:'installUpdate'});
  await expect(modal).toHaveCount(0);
  await page.locator('.host-bar nav [data-host-command=configuration]').click();
  const option = page.getByLabel('Check for updates at startup');
  await expect(option).toBeChecked();
  await option.uncheck();
  await page.locator('.host-settings .primary').click();
  expect(await last()).toMatchObject({type:'hostPreferences', preferences:{CheckUpdates:false},save:true});
});

test('compact open menu, recent result, reload state and Markdown export route', async ({page}) => {
  await start(page);
  await load(page, 'markdown', 260, false);
  const more = page.locator('#host-more');
  await more.click();
  const reload = page.locator('[data-host-command=reload]');
  await expect(reload).toBeDisabled();
  await page.locator('[data-host-command=exportPlain]').click();
  await expect.poll(() => page.evaluate(() => (window as any).chrome.webview.packets.some((p:any) => p.type === 'exportMarkdown'))).toBe(true);
  await load(page);
  await page.locator('#source-mode').click();
  await more.click();
  await expect(reload).toBeEnabled();
  await expect(page.locator('[data-host-command=toggleMode]')).toContainText('렌더링으로 전환');
  await page.locator('[data-host-command=sidebar]').click();
  await more.click();
  await expect(page.locator('[data-host-command=sidebar]')).toContainText('사이드바 표시');
  await page.keyboard.press('Escape');
  await expect(page.locator('#host-open-options')).toBeVisible();
  await page.setViewportSize({width:850,height:620});
  await page.locator('#host-open-options').press('ArrowUp');
  await page.keyboard.press('Enter');
  const search = page.getByRole('textbox', {name:'최근 문서 검색'});
  await search.fill('notes');
  await search.dispatchEvent('keydown', {key:'Enter', isComposing:true});
  await expect(search).toBeVisible();
  await search.press('Enter');
  expect(await page.evaluate(() => (window as any).chrome.webview.packets.at(-1))).toMatchObject({name:'openPath',path:'C:/docs/notes.txt'});
});

test('two-row editor and focus layout share controls, document and sidebar state', async ({page}) => {
  await start(page, 'en');
  await load(page);
  const toggle = async (label: string) => {
    await page.locator('#host-more').click();
    await page.getByRole('menuitem',{name: label}).click();
  };
  const top = async () => (await page.locator('#editor-scroll').boundingBox())!.y;
  await expect(page.locator('.host-bar .tab-select')).toHaveCount(1);
  await expect(page.locator('.host-bar #find')).toBeVisible();
  await expect(page.locator('#host-path')).toBeHidden();
  await expect(page.locator('.host-bar')).toHaveCSS('height','48px');
  await expect(page.locator('.sidebar-chooser')).toHaveCSS('height','40px');
  expect(await top()).toBe(88);
  await page.locator('.ProseMirror strong').first().click();
  const before = await page.evaluate(() => window.folio.snapshot());
  await toggle('Enter focus mode');
  await expect(page.locator('.host-sidebar')).toBeHidden();
  await expect(page.locator('.host-bar .mode-switch')).toBeVisible();
  expect(await top()).toBe(48);
  await page.locator('#host-format').click();
  await expect(page.locator('#heading-picker')).toBeVisible();
  expect(await top()).toBe(48);
  await page.locator('#heading-picker').click();
  await expect(page.locator('#format-popover')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#host-toolbar')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#host-toolbar')).toBeHidden();
  await page.locator('#source-mode').click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.locator('#rendered-mode').click();
  await toggle('Exit focus mode');
  await expect(page.locator('.host-sidebar')).toBeVisible();
  await expect(page.locator('#host-toolbar .mode-switch')).toBeVisible();
  expect(await top()).toBe(88);
  await page.locator('#host-sidebar-toggle').click();
  await toggle('Enter focus mode');
  await toggle('Exit focus mode');
  await expect(page.locator('.host-sidebar')).toBeHidden();
  expect(await page.evaluate(() => window.folio.snapshot())).toEqual(before);
});

test('narrow toolbar keeps history visible and edits the selected table', async ({page}) => {
  await start(page);
  await page.setViewportSize({width:850,height:620});
  for (const width of [260,420]) {
    await load(page,'markdown',width);
    await expect(page.locator('.format-bar')).toHaveCSS('height','40px');
    await page.locator('.ProseMirror strong').first().click();
    await expect(page.getByRole('button', {name:'굵게'})).toHaveAttribute('aria-pressed','true');
    await page.locator('#insert-options').click();
    await page.getByRole('menuitem',{name:'표 삽입'}).click();
    await expect(page.getByRole('dialog',{name:'표 크기 선택'})).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('td').first().click();
    await expect(page.locator('.format-bar')).toHaveCSS('height','40px');
    for (const button of ['#undo','#redo','#find','[data-command=table]']) {
      await expect(page.locator(button)).toBeInViewport({ratio:1});
    }
    await page.getByRole('button',{name:'표 편집'}).click();
    await page.locator('#format-popover [data-action=row-after]').click();
    await expect(page.locator('.ProseMirror tr')).toHaveCount(3);
    await page.locator('#undo').click();
    await expect(page.locator('.ProseMirror tr')).toHaveCount(2);
  }
});

test('inline formatting follows the caret in rendered and source modes without edits', async ({page}) => {
  await start(page, 'en');
  await load(page);
  const before = await page.evaluate(() => window.folio.snapshot());
  const marks = [['strong','Bold'], ['em','Italic'], ['del','Strikethrough']];
  for (const [selector, label] of marks) {
    await page.locator('.ProseMirror ' + selector).first().click();
    await expect(page.getByRole('button',{name:label, exact:true})).toHaveAttribute('aria-pressed','true');
  }
  await page.locator('#source-mode').click();
  await page.keyboard.press('Control+Home');
  for (const [, label] of marks) {
    const offset = (before as {text:string}).text.indexOf(label === 'Strikethrough' ? 'strike' : label.toLowerCase());
    await page.keyboard.press('Home');
    for (let i = 0; i <= offset; i++) await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button',{name:label, exact:true})).toHaveAttribute('aria-pressed','true');
  }
  expect(await page.evaluate(() => window.folio.snapshot())).toEqual(before);
});
