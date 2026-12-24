import { expect, test, type Page } from '@playwright/test';

async function load(page: Page, text: string) {
  await page.evaluate(text => (window as any).folio.receive({
    type: 'load', text, documentId: 'lists', name: 'lists.md', dirty: false,
  }), text);
}
const markdown = (page: Page): Promise<string> => page.evaluate(() => (window as any).folio.snapshot().text);
const last = (page: Page) => page.locator('.ProseMirror p').last();
const left = (page: Page) => last(page).evaluate(p =>
  Math.round(p.getBoundingClientRect().left + parseFloat(getComputedStyle(p).paddingLeft)));
async function keys(page: Page, ...keys: string[]) {
  for (const key of keys) await page.keyboard.press(key);
}
async function end(page: Page) {
  await last(page).click();
  await page.keyboard.press('End');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).folio);
});

for (const { name, parent, child, next, list } of [
  { name: 'task', parent: '* [x] ', child: '  * [x] ', next: '  * [ ] ', list: 'ul' },
  { name: 'ordered', parent: '4. ', child: '   1. ', next: '   2. ', list: 'ol' },
  { name: 'bullet', parent: '* ', child: '  * ', next: '  * ', list: 'ul' },
]) {
  const original = parent + '부모\n' + child + '**아랑**\n';
  const nested = `.ProseMirror > ${list} li ${list} > li`;

  test(`${name}: Backspace removes the marker then one level at a time`, async ({ page }) => {
    await load(page, original);
    await end(page);
    await keys(page, 'Enter');
    await expect(page.locator(nested)).toHaveCount(2);
    const emptyItem = await markdown(page);
    expect(emptyItem).toContain(next + '<br />');
    await load(page, emptyItem);
    await end(page);
    const x = await left(page);
    await keys(page, 'Backspace');
    await expect(page.locator(nested)).toHaveCount(1);
    expect(await left(page)).toBe(x);
    const unmarked = await markdown(page);
    await keys(page, 'Backspace');
    expect(await left(page)).toBe(x - 30);
    const outdented = await markdown(page);
    await keys(page, 'Control+z');
    expect(await markdown(page)).toBe(unmarked);
    await keys(page, 'Control+y');
    expect(await markdown(page)).toBe(outdented);
    await end(page);
    await keys(page, 'Backspace');
    expect(await left(page)).toBe(x - 60);
    await page.keyboard.insertText('본문');
    // History reparses Markdown. A loose parent may retain a blank line
    // before its nested list, but markers, indentation and text must match.
    expect((await markdown(page)).replace('부모\n\n', '부모\n')).toBe(original + '\n본문\n');
    await expect(page.locator('.ProseMirror > p')).toHaveText('본문');
  });

  test(`${name}: Tab and Shift+Tab move only the current line, Enter exits all lists`, async ({ page }) => {
    await load(page, original + next + 'ㅇ\n');
    await end(page);
    const x = await left(page);
    await keys(page, 'Tab');
    expect(await left(page)).toBe(x + 30);
    await keys(page, 'Shift+Tab');
    expect(await left(page)).toBe(x);
    await keys(page, 'Backspace', 'Backspace', 'Tab');
    expect(await left(page)).toBe(x + 30);
    await expect(page.locator(nested)).toHaveCount(1);
    await expect(page.locator(nested + ' strong')).toHaveText('아랑');
    const saved = await markdown(page);
    await load(page, saved);
    expect(await left(page)).toBe(x + 30);
    await end(page);
    await keys(page, 'Shift+Tab', 'Shift+Tab');
    expect(await left(page)).toBe(x - 30);
    await page.keyboard.insertText('설명');
    await load(page, await markdown(page));
    expect(await left(page)).toBe(x - 30);
    await expect(page.locator(nested)).toHaveText('아랑');
    await load(page, original);
    await end(page);
    await keys(page, 'Enter', 'Backspace', 'Enter');
    await page.keyboard.insertText('다음');
    expect(await markdown(page)).toBe(original + '\n다음\n');
  });

  test(`${name}: only child and only top-level item retain their indent without a marker`, async ({ page }) => {
    for (const prefix of [parent + '부모\n' + child, parent]) {
      await load(page, prefix + 'x\n');
      await end(page);
      const x = await left(page);
      await keys(page, 'Backspace', 'Backspace');
      expect(await left(page)).toBe(x);
      await expect(page.locator('.ProseMirror li')).toHaveCount(prefix === parent ? 0 : 1);
      await keys(page, 'Backspace');
      expect(await left(page)).toBe(x - 30);
      await page.keyboard.insertText('설명');
      await expect(last(page)).toHaveText('설명');
    }
  });
}

test('mixed nested lists exit inside their blockquote and keep preceding content', async ({ page }) => {
  await load(page, '> * [x] 부모\n>   1. 중간\n>      * 자식\n');
  await end(page);
  await keys(page, 'Enter', 'Backspace', 'Enter');
  await page.keyboard.insertText('인용');
  await expect(page.locator('.ProseMirror blockquote > p')).toHaveText('인용');
  await expect(page.locator('.ProseMirror li')).toHaveCount(3);
  await expect(page.locator('.ProseMirror input')).toBeChecked();
});

test('IME and range deletion do not trigger list shortcuts', async ({ page }) => {
  await load(page, '* [x] 이전\n* [ ] 한글\n');
  await end(page);
  await keys(page, 'Shift+Home', 'Backspace');
  await expect(page.locator('.ProseMirror input')).toHaveCount(2);
  const empty = await markdown(page);
  await page.locator('.ProseMirror').evaluate(editor => {
    editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    for (const key of ['Backspace', 'Enter', 'Tab']) {
      editor.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true, cancelable: true }));
    }
    editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  expect(await markdown(page)).toBe(empty);
  await keys(page, 'Backspace', 'Enter');
  await page.keyboard.insertText('본문');
  expect(await markdown(page)).toBe('* [x] 이전\n\n본문\n');
});
