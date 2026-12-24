import { test, expect, type Page } from '@playwright/test';

async function snapshot(page: Page) { return page.evaluate(() => (window as any).folio.snapshot()); }
async function load(page: Page, text: string) {
  await page.evaluate(text => (window as any).folio.receive({ type: 'load', text, documentId: 'navigation', name: '이동.md', dirty: false }), text);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const listeners: ((event: any) => void)[] = [];
    const host = (window as any).testHost = {
      preferences: { BodyLineHeight: 1.95, OutlineLineHeight: 2, DocumentAlignment: 'center', FontFamily: 'Malgun Gothic' },
      headings: [], packets: [] as any[],
      emit(packet: any) { listeners.forEach(listener => listener({ data: packet })); },
      state() { host.emit({ type: 'hostState', name: '이동.md', path: '', preferences: host.preferences, headings: host.headings }); },
    };
    (window as any).chrome = { webview: {
      addEventListener: (_type: string, listener: (event: any) => void) => listeners.push(listener),
      postMessage(packet: any) {
        host.packets.push(packet);
        if (packet.type === 'changed') { host.headings = packet.headings; host.state(); }
        if (packet.type === 'cursor') host.emit({ type: 'hostCursor', headingId: packet.headingId });
        if (packet.type === 'hostPreferences') {
          Object.assign(host.preferences, packet.preferences);
          host.emit({ type: 'configuration', bodyLineHeight: host.preferences.BodyLineHeight, documentAlignment: host.preferences.DocumentAlignment, fontFamily: host.preferences.FontFamily }); host.state();
        }
      },
    } };
  });
  await page.goto('/?native=1');
  await page.waitForFunction(() => !!(window as any).folio);
});

test('batch exit scrolls only the file list and keeps all actions accessible', async ({ page }) => {
  await page.setViewportSize({width: 620, height: 440});
  await page.goto('/?native=1&lang=en');
  await page.waitForFunction(() => !!(window as any).folio);
  const show = () => page.evaluate(() => (window as any).testHost.emit({
    type: 'hostDialog', id: 'exit', title: 'Save your changes?', message: 'If you exit without saving, your changes will be lost.',
    buttons: ['Save all and exit', 'Exit without saving', 'Cancel'],
    exitDocuments: Array.from({length: 30}, (_, i) => ({
      name: i ? 'notes.md' : 'Untitled.txt', folder: i ? 'C:/' + 'a'.repeat(140) + '/' + i : '', tab: i + 1
    }))
  }));
  await show();
  const dialog = page.getByRole('dialog', {name: 'Save changes to 30 documents?'});
  await expect(dialog.getByRole('button', {name:'Save all and exit'})).toBeFocused();
  await expect(dialog.getByText('New document · Tab 1')).toBeVisible();
  await dialog.getByRole('listitem').last().scrollIntoViewIfNeeded();
  expect(await dialog.evaluate(el => el.querySelector('ul')!.scrollTop > 0 && el.scrollHeight === el.clientHeight && el.scrollWidth === el.clientWidth)).toBe(true);
  for (const button of await dialog.getByRole('button').all()) await expect(button).toBeInViewport({ratio:1});
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).testHost.packets.filter((p:any) => p.type === 'hostDialogResult')))
    .toEqual([{type:'hostDialogResult', id:'exit', choice:2}]);
});

test('a single click on an external table link requests the default browser', async ({ page }) => {
  const url = 'https://example.org/docs?q=table#links';
  await load(page, '| Docs |\n| --- |\n| [Guide](' + url + ') |\n');
  await page.getByRole('link', { name: 'Guide' }).click();
  expect(await page.evaluate(() => (window as any).testHost.packets.at(-1))).toMatchObject({
    type: 'command', name: 'externalLink', url,
  });
});

test('body anchors reveal Korean headings and disambiguate duplicates in rendered mode', async ({ page }) => {
  const links = '[처음](#설치-방법) · [다음](#' + encodeURIComponent('설치-방법-1') + ') · [원문](#L3)';
  const filler = '본문 단락\n\n'.repeat(60);
  await load(page, links + '\n\n## 설치 **방법**\n\n' + filler + '## 설치 방법\n');
  const headings = page.locator('.ProseMirror h2');
  for (const [index, label] of ['처음', '다음'].entries()) {
    await page.getByRole('link', { name: label }).click();
    await expect(headings.nth(index)).toBeInViewport();
    expect(await headings.nth(index).evaluate(el => el.contains(getSelection()?.anchorNode ?? null))).toBe(true);
  }
  await page.getByRole('link', { name: '원문' }).click();
  await expect(page.locator('.cm-content')).toBeFocused();
  await expect(page.locator('.cm-activeLine')).toContainText('설치');
});

test('folder controls send only root IDs and stay usable at minimum sidebar width', async ({ page }) => {
  await page.goto('/?native=1&lang=en');
  await page.waitForFunction(() => !!(window as any).folio);
  await page.evaluate(() => {
    const host = (window as any).testHost;
    host.preferences.SidebarWidth = 200;
    host.state();
    host.emit({type:'folderRegistry', roots:[{ id:'saved', path:'C:/Work/Long Project Name', favorite:false }]});
  });
  const pane = page.locator('.folder-pane');
  await expect(page.locator('[data-folder=openFolder], [data-host-command=openFolder], .root-add')).toHaveCount(0);
  await expect(page.locator('#host-open-menu [data-host-command=registerFolder]')).toHaveCount(1);
  await expect(pane.locator('[data-folder=reveal]')).toBeDisabled();
  await expect(pane.locator('input, .roots-heading, [data-section]')).toHaveCount(0);
  await expect(pane.locator('.folder-actions + .folder-tree > .root-row:first-child')).toBeVisible();
  await pane.getByRole('button',{name:'Add folder',exact:true}).click();
  await pane.getByRole('button',{name:'Add to favorites'}).click();
  await expect(pane.locator('.root-row button')).toHaveCount(2);
  await pane.locator('.root-name').click({button:'right'});
  const menu = page.locator('.file-actions-menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Open in File Explorer','Copy full pathCtrl+Shift+C','Paste hereCtrl+V','Add to favorites','Remove folder from list',
  ]);
  await expect(menu.getByRole('separator')).toHaveCount(2);
  await menu.getByRole('menuitem',{name:'Remove folder from list'}).click();
  expect(await pane.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => (window as any).testHost.packets.filter((p:any) => p.type === 'command')
    .map((p:any) => [p.name,p.path]))).toEqual([['registerFolder',''],['toggleFavorite','saved'],['unregisterFolder','saved']]);
});

test('Explorer menu, file selection, copy/paste, recycle and refresh stay scoped to the file tree', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost, root = 'C:/Work';
    host.state();
    host.emit({ type: 'folderRegistry', roots: [{ id: 'work', path: root }] });
    host.emit({ type: 'folderRoot', rootId: 'work', target: root });
    host.showEntries = (names: string[]) => {
      const req = host.packets.findLast((p: any) => p.type === 'listFolder');
      host.emit({ ...req, type: 'folderEntries', root, entries: [
        { name: 'docs', path: root + '/docs', directory: true },
        ...names.map(name => ({ name, path: root + '/' + name })),
      ] });
    };
    host.showEntries(['한 글.md', 'b.pdf', 'c.zip']);
  });
  const tree = page.locator('.folder-tree');
  const last = (type: string) => page.evaluate(type => (window as any).testHost.packets.findLast((p: any) => p.type === type), type);
  await tree.locator('.root-name').press('Shift+F10');
  await page.getByRole('menuitem',{name:'탐색기에서 열기'}).click();
  expect(await last('command')).toMatchObject({name:'openFolderInExplorer', path:'work'});
  await tree.locator('[data-kind=folder]').click({button:'right'});
  await expect(page.getByRole('menuitem',{name:/즐겨찾기|폴더 등록 해제/})).toHaveCount(0);
  await page.keyboard.press('Escape');
  const files = tree.locator('[data-kind=file]');
  await files.first().click();
  await files.last().click({ modifiers: ['Shift'] });
  await expect(tree.locator('[aria-selected=true]')).toHaveCount(3);
  await files.nth(1).click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+c');
  expect(await last('fileAction')).toMatchObject({action:'copy', rootId:'work', folder:'C:/Work', names:['한 글.md','c.zip']});
  await page.keyboard.press('Control+Shift+c');
  expect(await last('command')).toMatchObject({name:'copySelectedPath', path:'C:/Work/한 글.md\r\nC:/Work/c.zip'});
  await files.first().click({button:'right'});
  await page.getByRole('menuitem', {name:'휴지통으로 이동'}).click();
  expect(await last('fileAction')).toMatchObject({action:'recycle', names:['한 글.md','c.zip']});
  await files.nth(1).click();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', {name:'탐색기에서 표시'}).click();
  expect(await last('fileAction')).toMatchObject({action:'explore', names:['b.pdf']});
  await page.keyboard.press('Delete');
  expect(await last('fileAction')).toMatchObject({action:'recycle', names:['b.pdf']});
  await tree.locator('[data-kind=folder]').click();
  await page.keyboard.press('Control+v');
  expect(await last('fileAction')).toMatchObject({action:'paste',folder:'C:/Work/docs',names:[]});
  await tree.locator('.root-name').press('Control+v');
  expect(await last('fileAction')).toMatchObject({action:'paste',folder:'C:/Work'});
  await page.evaluate(() => {
    const host = (window as any).testHost;
    host.emit({type:'fileResult', rootId:'work', folder:'C:/Work', paths:['C:/Work/new.md']});
    host.showEntries(['new.md']);
  });
  await expect(files.first()).toBeFocused();
  await expect(files.first()).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => {
    const host = (window as any).testHost;
    host.emit({type:'refreshFolders'});
    host.showEntries(['changed.md']);
  });
  await expect(files.first()).toContainText('changed.md');
  await expect(files.first()).toHaveAttribute('aria-selected', 'false');
  await tree.locator('.root-name').press('Delete');
  expect((await last('fileAction')).action).toBe('paste');
});

test('opening an individual file never creates a root and reveal requires registration', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    host.emit({type:'hostState',documentId:'file',path:'C:/work/notes.md',preferences:host.preferences,tabs:[]});
  });
  await page.locator('[data-pane=files]').click();
  await expect(page.locator('.folder-tree .root-row')).toHaveCount(0);
  const reveal = page.locator('[data-folder=reveal]');
  await expect(reveal).toBeDisabled();
  await page.evaluate(() => (window as any).testHost.emit({type:'folderRegistry', roots:[{id:'work',path:'C:/work',favorite:false}]}));
  await expect(reveal).toBeEnabled();
  await reveal.click();
  await expect(page.locator('.root-name')).toHaveAttribute('aria-expanded','true');
  await page.evaluate(() => (window as any).testHost.emit({type:'folderRegistry',roots:[]}));
  await expect(reveal).toBeDisabled();
  await expect(page.locator('.folder-tree .root-row')).toHaveCount(0);
});

test('one flat tree pins starred roots first and preserves expansion and registration order', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const roots = ['alpha','beta','gamma'].map(id => ({id, path:'C:/' + id, favorite:id === 'gamma'}));
    // Each native message carries a fresh snapshot, independent of the next toggle.
    const registry = () => host.emit({type:'folderRegistry', roots:structuredClone(roots)});
    const send = (window as any).chrome.webview.postMessage;
    (window as any).chrome.webview.postMessage = (packet:any) => {
      send(packet);
      if (packet.name === 'toggleFavorite') {
        const root = roots.find(r => r.id === packet.path)!;
        root.favorite = !root.favorite;
        registry();
      }
    };
    registry();
  });
  const tree = page.locator('.folder-tree');
  const beta = tree.locator('.root-row[data-root-id=beta]');
  await expect(tree.locator('.root-name')).toHaveText(['gamma','alpha','beta']);
  await expect(tree.locator(':scope > :not(.root-row)')).toHaveCount(0);
  await beta.locator('.root-name').click();
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const req = host.packets.findLast((p:any) => p.type === 'listFolder');
    host.emit({...req, type:'folderEntries', root:req.path, entries:[{path:'C:/beta/notes.md', name:'notes.md'}]});
  });
  await beta.locator('.root-star').click();
  await expect(beta.locator('.root-star')).toHaveAttribute('aria-pressed','true');
  await expect(beta.locator('.root-star')).toBeFocused();
  await expect(tree.locator('.root-name')).toHaveText(['beta','gamma','alpha']);
  await expect(tree.getByText('notes.md')).toHaveCount(1);
  await beta.locator('.root-star').click({button:'right'});
  await page.getByRole('menuitem',{name:'즐겨찾기 해제'}).click();
  await expect(beta.locator('.root-star')).toHaveAttribute('aria-pressed','false');
  await expect(beta.locator('.root-name')).toBeFocused();
  await expect(tree.locator('.root-name')).toHaveText(['gamma','alpha','beta']);
  await expect(beta.locator('.root-name')).toHaveAttribute('aria-expanded','true');
  await expect(tree.getByText('notes.md')).toHaveCount(1);
  await tree.locator('.favorite-row .root-star').click();
  await expect(tree.locator('.favorite-row, .roots-heading')).toHaveCount(0);
  await expect(tree.locator('.root-name')).toHaveText(['alpha','beta','gamma']);
  await beta.locator('.root-name').press('Shift+F10');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem',{name:'즐겨찾기 등록'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(beta.locator('.root-star')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(() => (window as any).testHost.packets.filter((p:any) => p.type === 'listFolder').length)).toBe(1);
});

test('registered roots are lazy and ignore responses from removed roots or previous refreshes', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const roots = [{ id:'a', path:'C:/a/docs', favorite:true }, { id:'b', path:'C:/b/docs', favorite:false }];
    host.emit({type:'folderRegistry', roots});
    host.removeFirst = () => host.emit({type:'folderRegistry', roots:roots.slice(1)});
    host.reply = (index:number, name:string) => {
      const req = host.packets.filter((p:any) => p.type === 'listFolder')[index];
      host.emit({...req, type:'folderEntries', root:req.path, entries:[{path:req.path + '/' + name, name}]});
    };
  });
  const tree = page.locator('.folder-tree');
  await expect(tree.locator('.root-row small')).toHaveText(['a','b']);
  expect(await page.evaluate(() => (window as any).testHost.packets.some((p:any) => p.type === 'listFolder'))).toBe(false);
  await tree.locator('.favorite-row .root-name').click();
  await tree.locator('.root-row .root-name').last().click();
  await page.locator('[data-folder=refresh]').click();
  await page.evaluate(() => {
    const host = (window as any).testHost;
    host.removeFirst();
    host.reply(3, 'current.md');
    host.reply(2, 'removed.md');
    host.reply(1, 'stale.md');
  });
  await expect(tree.locator('.file-tree-row')).toHaveText(['current.md']);
  await expect(tree.locator('.favorite-row')).toHaveCount(0);
  await expect(tree.locator('.root-row')).toHaveCount(1);
});

test('first save follows the tree selection across new tabs, reselection and unregister', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    host.state = () => host.emit({ type: 'hostState', documentId: host.id, path: '', preferences: host.preferences });
    host.emit({type:'folderRegistry', roots:[{id:'work', path:'C:/Work', favorite:false}]});
    host.list = (entries: any[]) => {
      const req = host.packets.findLast((p:any) => p.type === 'listFolder');
      host.emit({...req, type:'folderEntries', root:'C:/Work', entries});
    };
  });
  const saveFolder = () => page.evaluate(async () => {
    const host = (window as any).testHost;
    await window.folio.receive({type:'snapshot', requestId:'save', forSave:true});
    return host.packets.findLast((p:any) => p.type === 'snapshot').saveFolder;
  });
  expect(await saveFolder()).toBeUndefined();
  await page.locator('.root-name').click();
  await page.evaluate(() => (window as any).testHost.list([{name:'문서',path:'C:/Work/문서',directory:true}]));
  expect(await saveFolder()).toBe('C:/Work');
  const folder = page.getByRole('treeitem', {name:'문서'});
  await folder.click();
  await page.evaluate(() => { const host = (window as any).testHost; host.id = 'new'; host.state(); });
  await expect(folder).toHaveAttribute('aria-selected','true');
  expect(await saveFolder()).toBe('C:/Work/문서');
  await folder.press('ArrowRight');
  await page.evaluate(() => (window as any).testHost.list([{name:'notes.md',path:'C:/Work/문서/notes.md'}]));
  await page.getByRole('treeitem', {name:'notes.md'}).click();
  expect(await saveFolder()).toBe('C:/Work/문서');
  await page.locator('.root-name').click();
  expect(await saveFolder()).toBe('C:/Work');
  await page.evaluate(() => (window as any).testHost.emit({type:'folderRegistry', roots:[]}));
  expect(await saveFolder()).toBeUndefined();
});

test('save refreshes the actual destination and highlights the file without moving editor focus', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const root = 'C:/Work';
    host.state = () => host.emit({type:'hostState', documentId:'draft', path:host.path ?? '', preferences:host.preferences});
    host.state();
    host.emit({type:'folderRegistry', roots:[{id:'work',path:root,favorite:false}]});
    host.emit({type:'folderRoot', rootId:'work', target:root});
    host.latest = () => host.packets.findLast((p:any) => p.type === 'listFolder');
    host.list = (entries:any[], req = host.latest()) => host.emit({...req, type:'folderEntries', root, entries});
    host.list([]);
  });
  const editor = page.locator('.ProseMirror');
  await editor.focus();
  const requests = await page.evaluate(() => {
    const host = (window as any).testHost;
    const old = host.latest();
    host.path = 'C:/Work/New/저장.md';
    host.emit({type:'saved',documentId:'draft',path:host.path});
    host.state();
    const refreshed = host.latest();
    host.list([{name:'New',path:'C:/Work/New',directory:true}]);
    const nested = host.latest();
    host.list([{name:'저장.md',path:host.path}]);
    host.list([],old);
    return [old.requestId !== refreshed.requestId, refreshed.path, nested.path];
  });
  expect(requests).toEqual([true,'C:/Work','C:/Work/New']);
  await expect(page.locator('.file-tree-row.current-file[aria-selected=true]')).toHaveText('저장.md');
  await expect(editor).toBeFocused();
});

test('folder chevrons rotate on click and keyboard navigation while sibling labels stay aligned', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const root = 'C:/project';
    host.emit({type:'folderRegistry', roots:[{id:'project', path:root, favorite:false}]});
    host.emit({type:'folderRoot', rootId:'project', target:root});
    const request = host.packets.findLast((packet: any) => packet.type === 'listFolder');
    host.emit({...request, type:'folderEntries', root, entries:[
      {name:'src', path:root + '/src', directory:true, link:false},
      {name:'index.html', path:root + '/index.html', directory:false, link:false},
    ]});
  });
  const tree = page.locator('.folder-tree');
  const folder = tree.getByRole('treeitem', {name:'src', exact:true});
  const file = tree.getByRole('treeitem', {name:'index.html', exact:true});
  const arrow = folder.locator('.file-caret svg');
  await expect(arrow).toHaveCSS('width', '14px');
  await expect(arrow).toHaveCSS('transform', 'none');
  await expect(file.locator('.workspace-file-icon.icon-html')).toBeVisible();
  await expect(folder.locator('.icon-folder')).toBeVisible();
  expect((await file.getByText('index.html').boundingBox())?.x).toBe((await folder.getByText('src').boundingBox())?.x);
  await folder.locator('.file-caret').click();
  await expect(folder).toBeFocused();
  await expect(folder.locator('.icon-folderOpen')).toBeVisible();
  await expect(arrow).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)');
  await page.keyboard.press('ArrowLeft');
  await expect(folder).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
});

test('file types and selected icons stay consistent across tree, tabs, open list and recent files', async ({ page }) => {
  const cases = [
    ['architecture_decision_record_en.md', 'markdown'], ['notes.txt', 'text'], ['app.LOG', 'text'],
    ['main.py', 'code'], ['server.ts', 'code'], ['worker.js', 'code'], ['App.TSX', 'component'], ['Panel.jsx', 'component'],
    ['settings.json', 'json'], ['config.jsonc', 'json'], ['a.yml', 'yaml'], ['b.YAML', 'yaml'],
    ['index.htm', 'html'], ['index.html', 'html'], ['style.css', 'style'], ['theme.scss', 'style'],
    ['photo.PNG', 'image'], ['logo.SVG', 'vector'], ['unknown.dat', 'other'], ['LICENSE', 'other'],
  ];
  await page.evaluate(names => {
    const host = (window as any).testHost;
    const root = 'C:/workspace';
    const tabs = names.map((name, i) => ({
      name, id: String(i), path: root + '/' + name, kind: /[.](png|svg)$/i.test(name) ? 'image' : i ? 'text' : 'markdown',
    }));
    host.preferences.RecentFiles = tabs.map(t => t.path);
    host.stateForTab = (i: number) => host.emit({ type:'hostState', ...tabs[i], documentId:tabs[i].id, tabs, preferences:host.preferences });
    host.stateForTab(0);
    host.emit({type:'folderRegistry', roots:[{id:'project', path:root, favorite:false}]});
    host.emit({type:'folderRoot', rootId:'project', target:root});
    const req = host.packets.findLast((p:any) => p.type === 'listFolder');
    host.emit({ ...req, type:'folderEntries', root, entries:[...tabs, {name:'shared',path:root+'/shared',directory:true,link:true}] });
  }, cases.map(([name]) => name));
  const tree = page.locator('.folder-tree');
  await expect(tree.locator('.icon-folderLink')).toBeVisible();
  await expect(tree.getByRole('treeitem',{name:'shared'})).not.toHaveAttribute('aria-expanded');
  const first = page.locator('.tab-select').first();
  await expect(first).toHaveAccessibleName(cases[0][0]);
  expect(await first.locator('.tab-name').evaluate(el =>
    el.lastChild?.textContent === '_en.md' && el.firstElementChild!.scrollWidth > el.firstElementChild!.clientWidth && el.scrollWidth <= el.clientWidth
  )).toBe(true);
  const icons = (selector:string) => page.locator(selector + ' .workspace-file-icon').evaluateAll(nodes =>
    nodes.map(n => [n.classList.item(1), n.querySelector('path')!.getAttribute('d'), n.getAttribute('aria-hidden')]));
  const expected = await icons('.tab-select');
  expect(expected.map(([cls]) => cls)).toEqual(cases.map(([,type]) => 'icon-' + type));
  expect(expected.every(([,path,hidden]) => path && hidden === 'true')).toBe(true);
  expect(new Set(expected.map(([,path]) => path)).size).toBe(11);
  expect((await icons('.folder-tree .file-tree-row')).slice(0, cases.length)).toEqual(expected);
  await page.evaluate(() => (window as any).testHost.stateForTab(1));
  await page.evaluate(() => window.folio.receive({type:'theme',value:'dark'}));
  await page.locator('.tab-nav button').last().click();
  expect(await icons('#open-file-list')).toEqual(expected);
  for (const selector of ['.file-tree-row[aria-selected=true]', '.document-tab.active', '#open-file-list [aria-checked=true]']) {
    await expect(page.locator(selector + ' .icon-text')).toHaveCSS('color','rgb(159, 223, 201)');
  }
  await expect(first.locator('.icon-markdown')).toHaveCSS('color','rgb(187, 202, 199)');
  await page.keyboard.press('Escape');
  await page.locator('#host-open-options').click();
  await page.locator('#host-open-menu [data-host-command=recent]').click();
  expect(await icons('.host-recent-list')).toEqual(expected);
  await page.keyboard.press('Escape');
  await page.locator('#host-new').click();
  expect(await icons('#host-new-menu')).toEqual(expected.slice(0,2));
});

test('open file menu keeps every file accessible in at most twenty rows', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const tabs = Array.from({length:25}, (_, i) => {
      const name = i < 2 ? 'index.ts' : `notes-${i}.md`;
      return {id:String(i), name, path:`C:/folder-${i}/${name}`, kind:'text', dirty:false};
    });
    host.emit({type:'hostState', name:tabs[24].name, path:tabs[24].path, documentId:'24', tabs, preferences:host.preferences});
  });
  const toggle = page.getByRole('button', {name:'열린 파일 목록'});
  await toggle.click();
  const menu = page.getByRole('menu', {name:'열린 파일 목록'});
  const items = menu.getByRole('menuitemradio');
  await expect(items).toHaveCount(25);
  await expect(items.last()).toBeFocused();
  await expect(items.last()).toHaveAttribute('aria-checked','true');
  await expect(items.first()).toHaveText('index.ts — folder-0');
  await expect(items.first()).toHaveAttribute('title','C:/folder-0/index.ts');
  await expect(items.first()).toHaveCSS('font-size','13px');
  expect(await menu.evaluate(el => el.clientHeight)).toBe(20 * 28);
  await page.setViewportSize({width:900,height:440});
  await expect.poll(() => menu.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
  await page.keyboard.press('Home'); await expect(items.first()).toBeFocused();
  await page.keyboard.press('Escape'); await expect(menu).toBeHidden(); await expect(toggle).toBeFocused();
  await page.getByRole('button', {name:'다음 탭'}).click();
  await expect(page.locator('.tab-select').first()).toBeFocused();
  await expect(page.locator('.tab-select').last()).toHaveAttribute('aria-selected', 'true');
  const strip = page.locator('.tab-items');
  const focusedTab = page.locator('.document-tab').first();
  await expect(strip).toHaveCSS('scrollbar-width', 'none');
  await expect(strip).toHaveCSS('overflow-y', 'hidden');
  await expect(focusedTab).toBeInViewport({ratio:1});
  await expect(focusedTab).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(focusedTab.locator('.tab-select')).toHaveCSS('outline-style', 'none');
  await expect(page.locator('.document-tab.active')).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  await page.keyboard.press('End');
  await expect(page.locator('.document-tab').last()).toBeInViewport({ratio:1});
});

test('outline clicks focus and reveal headings in both modes, including repeated selection', async ({ page }) => {
  const text = '# 시작\n\n' + '긴 본문입니다.\n\n'.repeat(70) + '## 목적지\n\n끝 본문\n';
  await load(page, text);
  const before = await snapshot(page);
  for (const mode of ['렌더링', '원문']) {
    await page.getByRole('tab', { name: mode, exact: true }).click();
    await page.locator('#host-filter').fill('목적지');
    await page.getByRole('treeitem').filter({ hasText: '목적지' }).click();
    if (mode === '렌더링') {
      await expect(page.locator('.ProseMirror h2')).toBeInViewport();
      await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('h2')?.textContent)).toBe('목적지');
      await page.locator('#editor-scroll').evaluate(el => el.scrollTop = 0);
      await page.getByRole('treeitem').filter({ hasText: '목적지' }).click();
      await expect(page.locator('.ProseMirror h2')).toBeInViewport();
    } else {
      await expect(page.locator('.cm-line').filter({ hasText: '## 목적지' })).toBeInViewport();
    }
    await expect(page.getByRole('treeitem').filter({ hasText: '목적지' })).toHaveAttribute('aria-selected', 'true');
  }
  expect(await snapshot(page)).toEqual(before);
});

test('first table boundary accepts Enter, text, and undo without changing table metadata', async ({ page }) => {
  const text = '<!-- folio:table:v1 widths=140,220 -->\n\n| 머리 | 둘째 |\n| :--- | ---: |\n| 본문 | 값 |\n';
  await load(page, text);
  const before = await snapshot(page);
  await page.locator('th p').first().click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.ProseMirror-gapcursor')).toHaveCSS('display', 'block');
  expect(await snapshot(page)).toEqual(before);
  await page.keyboard.press('Enter');
  await expect(page.locator('.ProseMirror > p').first()).toBeVisible();
  await page.keyboard.insertText('표 앞 한글');
  await expect(page.locator('.ProseMirror > p').first()).toHaveText('표 앞 한글');
  expect((await snapshot(page)).text).toContain('widths=140,220');
  await expect(page.locator('th').first()).toHaveText('머리');
  await page.locator('#undo').click();
  await expect(page.locator('.ProseMirror > p').first()).toBeEmpty();
  await page.locator('#undo').click();
  expect(await snapshot(page)).toMatchObject({ text, dirty: false });
  await page.locator('#redo').click();
  await page.locator('#redo').click();
  await page.getByRole('tab', { name: '원문', exact: true }).click();
  await page.getByRole('tab', { name: '렌더링', exact: true }).click();
  await expect(page.locator('.ProseMirror > p').first()).toHaveText('표 앞 한글');
  await expect(page.locator('table')).toHaveCount(1);
});

test('clicking above the first table creates a boundary cursor without editing', async ({ page }) => {
  await load(page, '| 머리 |\n| --- |\n| 본문 |\n');
  const before = await snapshot(page);
  await page.locator('.ProseMirror').click({ position: { x: 5, y: 3 } });
  await expect(page.locator('.ProseMirror-gapcursor')).toHaveCSS('display', 'block');
  expect(await snapshot(page)).toEqual(before);
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('앞줄');
  await expect(page.locator('.ProseMirror > p').first()).toHaveText('앞줄');
  await expect(page.locator('th')).toHaveText('머리');
});

test('typography scales independently, previews, cancels and resets without editing', async ({page}) => {
  await load(page, '# 제목\n\n본문 `코드`\n\n## 소제목\n\n### 항목\n\n#### 넷\n\n##### 다섯\n\n###### 여섯\n\n| 표 |\n| --- |\n| 내용 |\n');
  const before = await snapshot(page);
  const cssSize = (selector: string, size: number) =>
    expect(page.locator(selector).first()).toHaveCSS('font-size', size + 'px');
  for (const [selector, size] of Object.entries({
    '.host-tree-row':13, '.sidebar-chooser button':14, '#heading-picker':13,
    '#host-filter':13, '#app footer':12, '.ProseMirror p':14, '.ProseMirror table':13,
    '.ProseMirror p code':12, '.ProseMirror h1':26, '.ProseMirror h2':20, '.ProseMirror h3':17,
    '.ProseMirror h4':14, '.ProseMirror h5':14, '.ProseMirror h6':14,
  })) await cssSize(selector, size);
  await expect(page.locator('.ProseMirror')).toHaveCSS('font-family', /Segoe UI Variable.*Malgun Gothic/);
  const settings = page.locator('.host-bar nav [data-host-command=configuration]');
  await settings.click();
  await expect(page.locator('#host-body-size')).toHaveValue('14');
  await page.locator('#host-ui-size').selectOption('16');
  await cssSize('.host-tree-row',16);
  await cssSize('.ProseMirror p',14);
  await page.locator('#host-body-size').selectOption('21');
  await cssSize('.ProseMirror p',21);
  await cssSize('.ProseMirror table',19.5);
  await cssSize('.ProseMirror p code',18);
  await cssSize('.ProseMirror h1',39);
  await cssSize('.host-tree-row',16);
  await page.locator('#host-zoom').selectOption('120');
  await expect(page.locator('#host-zoom-reset')).toHaveText('120%');
  await page.keyboard.press('Escape');
  await cssSize('.host-tree-row',13);
  await cssSize('.ProseMirror p',14);
  await expect(page.locator('#host-zoom-reset')).toHaveText('100%');
  await settings.click();
  await page.locator('#host-body-size').selectOption('17');
  await page.locator('#host-ui-size').selectOption('14');
  await page.locator('.host-dialog .primary').click();
  await settings.click();
  await expect(page.locator('#host-body-size')).toHaveValue('17');
  await expect(page.locator('#host-ui-size')).toHaveValue('14');
  await page.getByRole('button',{name:'기본값'}).click();
  await expect(page.locator('#host-body-size')).toHaveValue('14');
  await cssSize('.ProseMirror p',14);
  await page.keyboard.press('Escape');
  await cssSize('.ProseMirror p',17);
  await page.locator('#editor-scroll').dispatchEvent('wheel',{ctrlKey:true,deltaY:-100});
  await expect(page.locator('#host-zoom-reset')).toHaveText('110%');
  await page.keyboard.press('Control+0');
  await expect(page.locator('#host-zoom-reset')).toHaveText('100%');
  expect(await snapshot(page)).toEqual(before);
});

test('font settings preview, cancel, save, reset and validate without editing the document', async ({ page }) => {
  await load(page, '# 한글 제목\n\n본문 글꼴\n\n| 표 |\n| --- |\n| 내용 |\n');
  const before = await snapshot(page);
  const settings = page.getByRole('button', { name: '설정', exact: true });
  const font = page.getByRole('combobox', { name: '한글 글꼴', exact: true });
  await settings.click();
  await font.fill('Batang');
  await expect(page.locator('.ProseMirror')).toHaveCSS('font-family', /Batang/);
  await expect(page.locator('.host-tree-row')).toHaveCSS('font-family', /Batang/);
  await expect(page.locator('#host-font-preview')).toHaveCSS('font-family', /Batang/);
  await page.screenshot({ path: '../artifacts/font-settings.png' });
  await page.getByRole('button', { name: '취소', exact: true }).click();
  await expect(page.locator('.ProseMirror')).toHaveCSS('font-family', /Malgun Gothic/);
  await settings.click(); await font.fill('NanumGothic');
  await page.locator('.host-dialog').getByRole('button', { name: '저장', exact: true }).click();
  expect(await page.evaluate(() => (window as any).testHost.packets.filter((p: any) => p.type === 'hostPreferences' && p.save).at(-1).preferences.FontFamily)).toBe('NanumGothic');
  await settings.click(); await expect(font).toHaveValue('NanumGothic');
  await font.fill(''); await expect(page.locator('.host-dialog').getByRole('button', { name: '저장', exact: true })).toBeDisabled();
  await font.fill('invalid"font'); await expect(page.locator('.host-dialog').getByRole('button', { name: '저장', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '기본값', exact: true }).click();
  await expect(font).toHaveValue('Malgun Gothic');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ProseMirror')).toHaveCSS('font-family', /NanumGothic/);
  await page.getByRole('tab', { name: '원문', exact: true }).click();
  await expect(page.locator('.cm-scroller')).toHaveCSS('font-family', /Consolas, NanumGothic/);
  await page.getByRole('tab', { name: '렌더링', exact: true }).click();
  expect(await snapshot(page)).toEqual(before);
});

test('light workspace keeps selection distinct from hover after focus moves', async ({ page }) => {
  await page.evaluate(() => {
    const host = (window as any).testHost;
    const root = 'C:/notes';
    const tabs = ['one.md', 'two.md'].map(name => ({ id: name, name, path: root + '/' + name, kind: 'markdown' }));
    host.emit({ type: 'hostState', ...tabs[0], documentId: tabs[0].id, tabs, preferences: host.preferences });
    host.emit({type:'folderRegistry', roots:[{id:'project', path:root, favorite:false}]});
    host.emit({type:'folderRoot', rootId:'project', target:root});
    const request = host.packets.filter((packet: any) => packet.type === 'listFolder').at(-1);
    host.emit({ type: 'folderEntries', rootId: 'project', root, path: root, requestId: request.requestId, entries: tabs });
  });
  const rows = page.locator('.file-tree-row');
  await expect(rows.first()).toHaveCSS('height','32px');
  await expect(rows.first()).toHaveCSS('font-size','13px');
  await expect(page.locator('.folder-actions button').first()).toHaveCSS('font-size','13px');
  await expect(page.locator('.document-tab.active')).toHaveCSS('width','180px');
  await expect(page.locator('.document-tab.active .tab-select')).toHaveCSS('font-size','13px');
  const treeIcon = rows.first().locator('.icon-markdown');
  const activeIcon = page.locator('.document-tab.active .icon-markdown');
  await expect(activeIcon.locator('path')).toHaveAttribute('d', (await treeIcon.locator('path').getAttribute('d'))!);
  await expect(activeIcon).toHaveCSS('color', 'rgb(23, 93, 73)');
  await expect(treeIcon).toHaveCSS('color', 'rgb(23, 93, 73)');
  await expect(rows.last().locator('.workspace-file-icon')).toHaveCSS('color', 'rgb(70, 89, 102)');
  await rows.first().click();
  await rows.last().hover();
  await page.locator('.ProseMirror').focus();
  await expect(page.locator('.host-sidebar')).toHaveCSS('background-color', 'rgb(246, 248, 247)');
  await expect(rows.first()).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  await expect(rows.last()).toHaveCSS('background-color', 'rgb(247, 247, 247)');
  await expect(page.locator('.document-tab.active')).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  await expect(page.locator('.mode-switch button[aria-selected=true]').last()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.evaluate(() => (window as any).folio.receive({ type: 'theme', value: 'dark' }));
  await expect(rows.first()).toHaveCSS('background-color', 'rgb(51, 86, 74)');
});
