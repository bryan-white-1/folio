import { test, expect, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';

const edit = (page: Page, name: string) => page.locator('.image-editor [data-action="' + name + '"]');
const snapshot = (page: Page) => page.evaluate(() => (window as any).folio.snapshot());

async function start(page: Page, mime = 'image/png', lang = 'ko') {
  await page.goto('/?lang=' + lang);
  await page.waitForFunction(() => !!(window as any).folio);
  return page.evaluate(async mime => {
    const canvas = document.createElement('canvas');
    canvas.width = 240; canvas.height = 120;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f00'; ctx.fillRect(0, 0, 120, 120);
    ctx.fillStyle = '#00f'; ctx.fillRect(120, 0, 120, 120);
    const url = canvas.toDataURL(mime);
    const text = '![A](' + url + ' "title")<!-- folio:image:v1 width=200 -->\n\n![B](' + url + ')\n';
    await (window as any).folio.receive({ type:'load', documentId:'edit', name:'edit.md', text, dirty:false });
    return { text, url };
  }, mime);
}
async function openEditor(page: Page) {
  const node = page.locator('.folio-image').first();
  await node.locator('img').hover();
  await node.locator('.image-controls button').last().click();
  await expect(edit(page, 'right')).toBeVisible();
  await expect(page.locator('.ie-stage')).toBeVisible();
}
test('rotations, flips, reset, history and isolated Markdown replacement', async ({ page }) => {
  const { text, url } = await start(page);
  await openEditor(page);
  for (const name of ['right','flipY','reset']) await edit(page, name).click();
  await expect(edit(page, 'apply')).toBeDisabled();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.ie-size')).toContainText('120 × 240');
  await page.keyboard.press('Control+y');
  await expect(edit(page, 'apply')).toBeDisabled();
  await edit(page, 'undo').click();
  await edit(page, 'apply').click();
  await expect(page.locator('.image-editor')).toHaveCount(0);
  const img = page.locator('.folio-image img').first();
  await expect(img).toHaveJSProperty('naturalHeight', 240);
  expect(await img.evaluate((el: HTMLImageElement) => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.drawImage(el, 0, 0); return [...ctx.getImageData(5, 5, 1, 1).data];
  })).toEqual([0,0,255,255]);
  const state = await snapshot(page);
  expect(state.text).toContain(' "title")<!-- folio:image:v1 width=200 -->');
  expect(state.text).toContain('![B](' + url + ')');
  expect(state.dirty).toBe(true);
  await page.locator('#undo').click();
  expect((await snapshot(page)).text).toBe(text);
  await page.locator('#redo').click();
  expect((await snapshot(page)).text).toBe(state.text);
});
test('crop, move, aspect lock, pixel and percent scaling, validation on narrow screens', async ({page}) => {
  await page.setViewportSize({width:480, height:720});
  await start(page, 'image/webp', 'en');
  await openEditor(page);
  await page.getByRole('button', {name:'Crop',exact:true}).click();
  await page.getByText('1:1',{exact:true}).click();
  await expect(page.locator('.ie-size')).toContainText('96 × 96');
  const box = page.locator('.ie-box');
  const b = (await box.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width, b.y + b.height / 2);
  await page.mouse.up();
  expect((await box.boundingBox())!.x).toBeGreaterThan(b.x);
  await edit(page,'confirm').click();
  await edit(page,'resize').click();
  const input = (name: string) => page.locator('.image-editor input[name='+ name +']');
  await input('percent').fill('50');
  await expect(input('height')).toHaveValue('48');
  await input('percent').fill('0');
  await expect(edit(page,'apply')).toBeDisabled();
  await input('percent').fill('50');
  await input('width').fill('64');
  await expect(input('height')).toHaveValue('64');
  await input('lock').uncheck();
  await input('height').fill('16500');
  await expect(edit(page,'apply')).toBeDisabled();
  await input('height').fill('32');
  expect(await page.locator('.image-editor').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await edit(page,'apply').click();
  const img = page.locator('.folio-image img').first();
  await expect(img).toHaveJSProperty('naturalWidth', 64);
  await expect(img).toHaveJSProperty('naturalHeight', 32);
  await expect(img).toHaveAttribute('src', /^data:image\/webp;/);
});
test('cancel leaves original intact, image tab saves a separate JPEG and keeps preview', async ({ page }) => {
  const { url } = await start(page, 'image/jpeg');
  const original = await snapshot(page);
  await openEditor(page);
  await edit(page,'half').click();
  await page.keyboard.press('Escape');
  expect(await snapshot(page)).toEqual(original);
  await page.evaluate(async url => {
    const w = window as any;
    const events = new EventTarget();
    w.chrome.webview = {
      addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events),
      postMessage(m: any) {
        if (m.op === 'copy') w.copy = m.data;
        events.dispatchEvent(new MessageEvent('message',{data:{ ...m, type:'imageEditResult', data:m.op === 'read' ? url : 'saved' }}));
      }
    };
    await w.folio.receive({ type:'load', documentId:'tab', kind:'image', name:'image.jpg', previewUrl:url });
  }, url);
  await page.locator('#image-edit').click();
  await edit(page,'left').click();
  await edit(page,'flipX').click();
  await edit(page,'apply').click();
  await expect(page.locator('.image-editor')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).copy)).toMatch(/^\/9j\//);
  await expect(page.locator('#image-preview img')).toHaveJSProperty('naturalWidth', 240);
  expect((await snapshot(page)).dirty).toBe(false);
});

test('free crop from a corner reaches Word with the new pixel size', async ({page}) => {
  await page.addInitScript(() => {
    const host = new EventTarget(), w = window as any;
    w.chunks = [];
    w.chrome.webview = Object.assign(host, { postMessage(m: any) {
      if (m.type !== 'wordExport') return;
      if (m.op === 'abort') w.error = m.message;
      if (m.op === 'chunk') w.chunks.push(m.data);
      if (m.op === 'finish') w.finished = true;
      queueMicrotask(() => host.dispatchEvent(new MessageEvent('message', {data:{
        type:'wordReply', requestId:m.requestId, sequence:m.sequence,
      }})));
    } });
  });
  await start(page);
  await openEditor(page);
  await edit(page,'crop').click();
  const corner = page.locator('[data-corner=se]');
  const bounds = (await corner.boundingBox())!;
  await page.mouse.move(bounds.x + 10, bounds.y + 10);
  await page.mouse.down();
  await page.mouse.move(bounds.x - 100, bounds.y - 50);
  await page.mouse.up();
  await edit(page,'apply').click();
  await expect(page.locator('.image-editor')).toHaveCount(0);
  const img = page.locator('.folio-image img').first();
  await expect(img).toHaveJSProperty('complete', true);
  const size = await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]);
  expect(size[0]).toBeLessThan(192);
  expect(size[1]).toBeLessThan(96);
  await page.evaluate(() => (window as any).folio.receive({type:'exportWord', documentId:'edit', requestId:'image-word'}));
  await page.waitForFunction(() => (window as any).finished || (window as any).error);
  const parts = await page.evaluate(() => (window as any).chunks as string[]);
  const files = unzipSync(Buffer.concat(parts.map(s => Buffer.from(s,'base64'))));
  const images = Object.entries(files).filter(([name]) => /^word\/media\/.*\.png$/.test(name));
  const sizes = images.map(([,data]) => [Buffer.from(data).readUInt32BE(16), Buffer.from(data).readUInt32BE(20)]);
  expect(sizes).toContainEqual(size);
  expect(sizes).toContainEqual([240,120]);
});
