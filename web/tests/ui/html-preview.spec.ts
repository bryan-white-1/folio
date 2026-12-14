import { test, expect, type Page } from '@playwright/test';

const load = (page: Page, name: string, text: string, resume = false) =>
  page.evaluate(p => window.folio.receive({ type: 'load', dirty: false, session: true, ...p }),
    { name, text, documentId: name, resume });
const snapshot = (page: Page) => page.evaluate(() => window.folio.snapshot());

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!window.folio);
});

test('HTML is isolated, static and never changes the source', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://blocked.invalid/**', route => { requests.push(route.request().url()); return route.abort(); });
  const text = `<!doctype html><html><head>
    <base href="https://blocked.invalid/"><meta http-equiv="refresh" content="0;url=https://blocked.invalid/redirect">
    <style>h1 { color: rgb(12, 34, 56); background-image:url(https://blocked.invalid/bg) }</style>
    <link rel="stylesheet" href="https://blocked.invalid/site.css"></head>
    <body><h1 onclick="this.remove()">Hello</h1>
    <script>document.body.remove()</script><iframe src="https://blocked.invalid/frame"></iframe>
    <a href="https://blocked.invalid/link">Link</a><img src="https://blocked.invalid/image"></body></html>`;
  await load(page, 'demo.HTM', text);
  const frame = page.frameLocator('#html-preview');
  await expect(page.locator('#html-preview')).toHaveAttribute('sandbox', 'allow-same-origin');
  await expect(page.locator('#source-editor')).toBeHidden();
  await expect(frame.locator('h1')).toHaveCSS('color', 'rgb(12, 34, 56)');
  await frame.locator('h1').click();
  await expect(frame.locator('h1')).toHaveText('Hello');
  await expect(frame.locator('script,iframe,base,a[href],[onclick],meta[http-equiv=refresh]')).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.keyboard.press('Control+Shift+m');
  await expect(page.locator('#source-editor')).toBeVisible();
  expect(await snapshot(page)).toMatchObject({ text, dirty: false, language: 'html' });
});

test('split view tracks edits and preserves mixed line endings, tab mode and undo', async ({ page }) => {
  const text = '<h1>First</h1>\r\n<p>Content</p>\n';
  await load(page, 'report.html', text);
  const frame = page.frameLocator('#html-preview');
  await page.locator('#html-split-mode').click();
  await expect(frame.locator('h1')).toHaveText('First');
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('<h2>Next</h2>');
  await expect(frame.locator('h2')).toHaveText('Next');
  await load(page, 'note.md', '# Note');
  await expect(page.locator('#html-preview')).toBeHidden();
  await expect(page.locator('#html-tools')).toBeHidden();
  await load(page, 'report.html', '', true);
  await expect(page.locator('#html-split-mode')).toHaveAttribute('aria-selected', 'true');
  await expect(frame.locator('h2')).toHaveText('Next');
  await page.keyboard.press('Control+z');
  await expect(frame.locator('h2')).toHaveCount(0);
  expect(await snapshot(page)).toMatchObject({ text, dirty: false });
  await page.locator('#html-preview-mode').click();
  await page.locator('#find').click();
  await expect(page.locator('.cm-search')).toBeVisible();
  await expect(page.locator('#html-preview')).toBeVisible();
});

test('preview scroll survives refresh, a narrow split and tab changes', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 800 });
  await load(page, 'long.html', '<body style="height:3000px"><h1>Start</h1></body>');
  const frame = page.frameLocator('#html-preview');
  const scroll = () => frame.locator('body').evaluate(el => el.ownerDocument.defaultView!.scrollY);
  await frame.locator('body').evaluate(el => el.ownerDocument.defaultView!.scrollTo(0, 640));
  await expect.poll(scroll).toBe(640);
  await page.locator('#html-refresh').click();
  await expect.poll(scroll).toBe(640);
  await page.locator('#html-split-mode').click();
  const source = await page.locator('#source-editor').boundingBox();
  const preview = await page.locator('#html-preview').boundingBox();
  expect(preview!.y).toBeGreaterThanOrEqual(source!.y + source!.height);
  await load(page, 'other.txt', 'test');
  await load(page, 'long.html', '', true);
  await expect.poll(scroll).toBe(640);
});

test('Save As and reload use the current file extension and buffer', async ({ page }) => {
  const text = '<p>Initial</p>';
  await load(page, 'plain.txt', text);
  const saved = (name: string) => page.evaluate(name => window.folio.receive({
    type: 'saved', ...window.folio.snapshot(), name,
  }), name);
  await saved('page.HTmL');
  const frame = page.frameLocator('#html-preview');
  await expect(frame.locator('p')).toHaveText('Initial');
  await page.evaluate(() => window.folio.receive({
    type: 'reloadFile', documentId: 'plain.txt', expectedRevision: (window.folio.snapshot() as { revision: number }).revision,
    text: '<p>New</p>', newline: '\n', bom: false,
  }));
  await expect(frame.locator('p')).toHaveText('New');
  await saved('plain.txt');
  await expect(page.locator('#html-preview')).toBeHidden();
  await expect(page.locator('#source-editor')).toBeVisible();
  expect(await snapshot(page)).toMatchObject({ text: '<p>New</p>', dirty: false, language: 'plain' });
});
