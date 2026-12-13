import { test, expect } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

test('Word export embeds source-mode diagrams, inline and referenced images in their original positions', async ({ page }) => {
  await page.addInitScript(() => {
    const host = new EventTarget();
    const chunks: string[] = [];
    const reply = (data: object) => queueMicrotask(() => host.dispatchEvent(new MessageEvent('message', { data })));
    const png = document.createElement('canvas'); png.width = 24; png.height = 12;
    const dataUrl = png.toDataURL();
    (window as any).wordTest = { chunks, dataUrl };
    (window as any).chrome.webview = Object.assign(host, {
      postMessage(m: any) {
        if (m.type === 'command' && m.name === 'exportWord') reply({ type: 'exportWord', documentId: 'test', requestId: 'word-test' });
        if (m.type !== 'wordExport') return;
        if (m.op === 'abort') (window as any).wordTest.error = m.message;
        if (m.op === 'chunk') chunks.push(m.data);
        if (m.op === 'finish') (window as any).wordTest.finished = m;
        reply({ type: 'wordReply', sequence: m.sequence, requestId: m.requestId, data: m.path === 'assets/image.png' ? dataUrl : '' });
      },
    });
  });
  await page.goto('/?native=1');
  await page.waitForFunction(() => !!window.folio);
  const before = await page.evaluate(async () => {
    const text = [
      '# 보고서', '', '[이동](#보고서)', '', '## 그림', '', '> 인용문', '', '![원본](' + (window as any).wordTest.dataUrl + ')',
      '', '| 항목 | 내용 |', '| --- | --- |', '| 이미지 | ![작은 그림][ref]<!-- folio:image:v1 width=40 --> |',
      '', '[ref]: assets/image.png', '', '3. **강조**', '4. 다음', '', '- [x] 완료', '- [ ] 대기', '', '~~~mermaid', 'flowchart LR', 'A[한글] --> B[완료]', '~~~',
      '', '~~~mermaid', 'invalid test diagram', '~~~', '', '![누락](missing.png)', '',
    ].join('\n');
    await window.folio.receive({ type: 'load', documentId: 'test', name: '보고서.md', mode: 'source', text, dirty: true });
    return window.folio.snapshot();
  });
  await page.locator('#host-more').click();
  await page.getByRole('menuitem', { name: 'Word 문서로 내보내기…' }).click();
  await page.waitForFunction(() => (window as any).wordTest.finished || (window as any).wordTest.error);
  const result = await page.evaluate(() => (window as any).wordTest);
  expect(result.error).toBeUndefined();
  expect(result.finished.warnings).toContain('대체된 항목 2개');
  expect(await page.evaluate(() => window.folio.snapshot())).toEqual(before);
  const zip = unzipSync(Buffer.concat(result.chunks.map((s: string) => Buffer.from(s, 'base64'))));
  const xml = strFromU8(zip['word/document.xml']);
  const rels = strFromU8(zip['word/_rels/document.xml.rels']);
  expect(xml).toContain('w:val="Heading1"');
  expect(xml).toContain('w:val="Heading2"');
  expect(xml).toContain('w:val="FolioQuote"');
  expect(xml).toContain('w:val="FolioCode"');
  expect(xml).toContain('w:val="FolioCell"');
  expect(xml).toContain('<w:tblCellMar>');
  const styles = strFromU8(zip['word/styles.xml']);
  const defaults = styles.match(/<w:pPrDefault>[\s\S]*?<\/w:pPrDefault>/)?.[0];
  expect(defaults).toContain('w:after="160"');
  expect(defaults).toContain('w:line="324"');
  const sectionHeading = styles.match(/<w:style\b[^>]*w:styleId="Heading2"[^>]*>[\s\S]*?<\/w:style>/)?.[0];
  expect(sectionHeading).toContain('<w:keepNext');
  expect(sectionHeading).toContain('w:before="360"');
  expect(xml).toContain('w:anchor="folio_1"');
  expect(xml).toMatch(/<w:tc>[\s\S]*?작은 그림[\s\S]*?<\/w:tc>/);
  expect(xml.match(/<w:drawing>/g)).toHaveLength(3);
  expect(xml).toContain('invalid test diagram');
  expect(xml).toContain('[누락]');
  expect(xml).not.toContain('base64,');
  const numbering = strFromU8(zip['word/numbering.xml']);
  expect(numbering).toContain('w:start w:val="3"');
  expect(numbering).toContain('w:lvlText w:val="☑"');
  expect(numbering).toContain('w:lvlText w:val="☐"');
  const media = [...rels.matchAll(/Target="(media\/[^"]+)"/g)].map(m => 'word/' + m[1]);
  expect(new Set(media).size).toBe(3);
  for (const path of media) expect(zip[path]?.length).toBeGreaterThan(0);
  expect(strFromU8(zip[media.find(p => p.endsWith('.svg'))!])).toContain('한글');
  const original = Buffer.from(result.dataUrl.split(',')[1], 'base64');
  expect(media.some(path => Buffer.from(zip[path]).equals(original))).toBe(true);
});
