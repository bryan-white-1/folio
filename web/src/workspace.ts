import { t, uiHtml } from './i18n';
import { actionIcon, fileIcon } from './workspace-icons';
import { installFolderTree } from './folder-tree';
type Packet = { type: string; [key: string]: any };
type Tab = { id: string; path: string; name: string; kind: string; dirty: boolean; external: boolean; externalVersion: string };

function fileLabel(name: string, parent = '') {
  const label = document.createElement('span');
  label.className = 'file-name';
  // Keep the extension and common language suffixes visible on long sibling tabs.
  const suffix = name.match(/(?:_(?:en|ko))?\.[a-z0-9]{1,9}$/i);
  const split = suffix?.index || name.length;
  const stem = document.createElement('span');
  stem.className = 'file-stem';
  stem.textContent = name.slice(0, split);
  label.append(stem, name.slice(split));
  if (parent) {
    const folder = document.createElement('span');
    folder.className = 'file-parent';
    folder.textContent = ' — ' + parent;
    label.append(folder);
  }
  return label;
}

export function installWorkspace(shell: HTMLElement, send: (p: Packet) => void, showPath: () => void) {
  const command = (name: string, path = '') => send({ type: 'command', name, path });
  const strip = document.createElement('div'); strip.className = 'document-tabs';
  const tabs = document.createElement('div'); tabs.className = 'tab-items'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', t('열린 파일'));
  const nav = document.createElement('div'); nav.className = 'tab-nav';
  function navButton(label: string, icon: Parameters<typeof actionIcon>[0]) {
    const button = document.createElement('button');
    button.title = t(label); button.setAttribute('aria-label', button.title);
    button.innerHTML = actionIcon(icon);
    nav.append(button); return button;
  }
  const prev = navButton('이전 탭', 'previous');
  const next = navButton('다음 탭', 'next');
  prev.title = t('이전 탭으로 초점 이동 · Enter로 열기');
  next.title = t('다음 탭으로 초점 이동 · Enter로 열기');
  const toggle = navButton('열린 파일 목록', 'down');
  const list = document.createElement('div'); list.id = 'open-file-list'; list.hidden = true;
  list.setAttribute('role', 'menu'); list.setAttribute('aria-label', t('열린 파일 목록'));
  toggle.setAttribute('aria-haspopup', 'menu'); toggle.setAttribute('aria-controls', list.id); toggle.setAttribute('aria-expanded', 'false');
  strip.hidden = true;
  strip.append(tabs, nav, list);
  shell.querySelector('.host-new')!.before(strip);
  const banner = document.createElement('div'); banner.className = 'external-notice'; banner.hidden = true;
  const message = document.createElement('span'); message.setAttribute('role', 'status');
  const keep = document.createElement('button'); keep.textContent = t('계속 편집');
  const action = document.createElement('button');
  banner.append(message, keep, action); document.getElementById('app')!.prepend(banner);
  const dismissed = new Map<string, string>();
  const sidebar = shell.querySelector<HTMLElement>('.host-sidebar')!;
  const outline = document.createElement('div'); outline.className = 'outline-pane';
  for (const node of [...sidebar.children]) if (node.tagName !== 'FOOTER') outline.append(node);
  const chooser = document.createElement('div'); chooser.className = 'sidebar-chooser';
  chooser.innerHTML = uiHtml(`<button data-pane="files">${actionIcon('folders')}파일</button><button data-pane="outline">${actionIcon('outline')}목차</button>`);
  const files = document.createElement('div'); files.className = 'folder-pane';
  sidebar.prepend(chooser, files, outline);
  let pane = 'outline', currentId = '', entries: Tab[] = [], tabKey = '';
  function selectPane(value: string) {
    pane = value; files.hidden = value !== 'files'; outline.hidden = value !== 'outline';
    chooser.querySelectorAll<HTMLElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pane === value)));
  }
  chooser.querySelectorAll<HTMLElement>('button').forEach(b => b.onclick = () => selectPane(b.dataset.pane!)); selectPane(pane);
  const folders = installFolderTree(files, send, fileLabel, () => selectPane('files'));
  function updateExternalNotice() {
    for (const [id, version] of dismissed) {
      if (!entries.some(tab => tab.id === id && tab.externalVersion === version)) dismissed.delete(id);
    }
    const tab = entries.find(item => item.id === currentId);
    banner.hidden = !tab?.external || dismissed.has(currentId);
    if (!tab || banner.hidden) return;
    const deleted = tab.externalVersion === 'deleted';
    action.hidden = deleted && tab.kind === 'image';
    const label = deleted ? t('디스크에서 파일이 삭제되었습니다.') : t('파일이 외부에서 변경되었습니다.');
    if (message.textContent !== label) message.textContent = label;
    keep.hidden = deleted || !tab.dirty;
    action.textContent = deleted ? t('다른 이름으로 저장') : tab.dirty ? t('내 변경을 버리고 다시 읽기') : t('다시 읽기');
    keep.onclick = () => {
      dismissed.set(tab.id, tab.externalVersion); banner.hidden = true;
      document.querySelector<HTMLElement>(document.getElementById('source-editor')!.hidden ? '.ProseMirror' : '.cm-content')?.focus();
    };
    action.onclick = () => send({ type: 'command', documentId: tab.id, name: deleted ? 'saveAs' : 'reload', path: tab.dirty && !deleted ? 'discard' : '' });
  }
  let focusedId = '';
  function focusTab(index: number) {
    const button = tabs.children[index]?.querySelector<HTMLButtonElement>('.tab-select');
    if (!button) return;
    button.focus({preventScroll:true}); tabs.children[index].scrollIntoView({block:'nearest', inline:'nearest'});
  }
  function moveTab(delta: number) {
    const index = entries.findIndex(item => item.id === focusedId);
    focusTab((index + delta + entries.length) % entries.length);
  }
  prev.onclick = () => moveTab(-1);
  next.onclick = () => moveTab(1);
  function fitMenu() {
    list.style.setProperty('--available-height', `${Math.max(0, window.innerHeight - strip.getBoundingClientRect().bottom - 4)}px`);
    list.style.right = `${Math.min(0, strip.getBoundingClientRect().right - list.offsetWidth - 8)}px`;
  }
  function showMenu(open: boolean) {
    list.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
    if (open) { fitMenu(); list.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus(); }
  }
  toggle.onclick = () => showMenu(list.hidden);
  toggle.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); showMenu(true); }
  };
  list.onkeydown = e => {
    if (e.key === 'Escape' || (e.key === 'Tab' && !e.ctrlKey)) {
      if (e.key === 'Escape') e.preventDefault();
      showMenu(false); toggle.focus(); return;
    }
    const index = [...list.children].indexOf(document.activeElement!);
    const positions: Record<string, number> = { ArrowDown:index + 1, ArrowUp:index - 1, Home:0, End:list.children.length - 1 };
    if (Object.hasOwn(positions, e.key)) {
      e.preventDefault();
      const pos = (positions[e.key] + list.children.length) % list.children.length;
      (list.children[pos] as HTMLElement)?.focus();
    }
  };
  document.addEventListener('pointerdown', e => { if (!list.hidden && !list.contains(e.target as Node) && !toggle.contains(e.target as Node)) showMenu(false); });
  document.addEventListener('focusin', e => {
    if (!strip.contains(e.target as Node)) focusedId = currentId;
    if (!list.hidden && !list.contains(e.target as Node) && e.target !== toggle) showMenu(false);
  });
  window.addEventListener('resize', () => { if (!list.hidden) fitMenu(); });
  function renderTabs(changedDocument: boolean) {
    const key = JSON.stringify([entries, currentId]); if (key === tabKey) return; tabKey = key;
    updateExternalNotice();
    const restoreTabFocus = tabs.contains(document.activeElement);
    const menuFocusId = (document.activeElement as HTMLElement)?.dataset.fileId;
    if (changedDocument || !entries.some(item => item.id === focusedId)) focusedId = currentId;
    if (changedDocument || !entries.length) showMenu(false);
    tabs.replaceChildren(); list.replaceChildren();
    for (const item of entries) {
      const row = document.createElement('div'); row.className = 'document-tab'; row.dataset.tabId = item.id; row.classList.toggle('active', item.id === currentId);
      const select = document.createElement('button'); select.className = 'tab-select'; select.setAttribute('role', 'tab'); select.setAttribute('aria-selected', String(item.id === currentId)); select.tabIndex = item.id === currentId ? 0 : -1;
      const duplicate = entries.filter(x => x.name.toLocaleLowerCase() === item.name.toLocaleLowerCase()).length > 1;
      const parent = item.path.split(/[\\/]/).slice(-2, -1)[0] ?? '';
      const filename = fileLabel(item.name, duplicate ? parent : '');
      filename.classList.add('tab-name');
      const fileTitle = filename.textContent + (item.dirty ? ' ●' : '');
      select.setAttribute('aria-label', fileTitle + (item.external ? ' ⚠' : ''));
      select.append(fileIcon(item.name, item.kind), filename);
      if (item.dirty) select.append('●');
      if (item.external) select.append('⚠');
      row.title = [item.name, item.path, item.external && t('외부 변경 · 다시 읽기 또는 저장 시 확인')].filter(Boolean).join('\n');
      select.onclick = () => item.id === currentId ? showPath() : command('activateTab', item.id);
      select.oncontextmenu = e => { e.preventDefault(); if (item.path) command('copySelectedPath', item.path); };
      select.onfocus = () => { focusedId = item.id; };
      select.onkeydown = e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); moveTab(e.key === 'ArrowLeft' ? -1 : 1); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); focusTab(e.key === 'Home' ? 0 : entries.length - 1); }
      };
      const close = document.createElement('button'); close.className = 'tab-close'; close.innerHTML = actionIcon('close'); close.setAttribute('aria-label', `${t('탭 닫기')}: ${item.name}`); close.onclick = () => command('closeTab', item.id);
      row.append(select, close); tabs.append(row);
      const option = document.createElement('button'); option.tabIndex = -1; option.dataset.fileId = item.id;
      option.setAttribute('role', 'menuitemradio'); option.setAttribute('aria-checked', String(item.id === currentId));
      option.title = item.path || item.name;
      option.setAttribute('aria-label', fileTitle);
      option.append(fileIcon(item.name, item.kind), filename.cloneNode(true));
      if (item.dirty) option.append('●');
      option.onclick = () => { showMenu(false); toggle.focus(); command('activateTab', item.id); };
      list.append(option);
    }
    strip.hidden = !entries.length;
    prev.hidden = next.hidden = entries.length < 2;
    if (restoreTabFocus) focusTab(entries.findIndex(item => item.id === focusedId));
    else if (changedDocument) tabs.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!list.hidden) {
      const options = [...list.querySelectorAll('button')];
      (options.find(option => option.dataset.fileId === menuFocusId) ?? options.find(option => option.dataset.fileId === currentId))?.focus();
    }
  }
  document.addEventListener('keydown', e => {
    if (e.isComposing || document.querySelector('dialog[open]') || !e.ctrlKey) return;
    if (e.key.toLowerCase() === 'w') { e.preventDefault(); e.stopImmediatePropagation(); command('closeTab', currentId); }
    else if (e.key === 'Tab' && entries.length) { e.preventDefault(); e.stopImmediatePropagation(); const i = entries.findIndex(x => x.id === currentId); command('activateTab', entries[(i + (e.shiftKey ? entries.length - 1 : 1)) % entries.length].id); }
    else if (e.key.toLowerCase() === 'g' && document.documentElement.dataset.documentKind === 'text') { e.preventDefault(); e.stopImmediatePropagation(); document.querySelector<HTMLButtonElement>('.text-tools button:last-child')?.click(); }
  }, true);
  function receive(packet: Packet) {
    folders.receive(packet);
    if (packet.type === 'hostState') {
      shell.querySelector<HTMLButtonElement>('[data-host-command="save"]')!.disabled = packet.kind === 'image';
      const changedDocument = currentId !== packet.documentId;
      entries = packet.tabs ?? []; currentId = packet.documentId ?? ''; renderTabs(changedDocument);
      if (packet.kind === 'text' || packet.kind === 'image') {
        outline.querySelector<HTMLElement>('#host-empty')!.textContent = packet.kind === 'image' ? t('이미지에는 목차가 없습니다.') : t('Text 파일에는 목차가 없습니다.');
        if (changedDocument && pane === 'outline') selectPane('files');
      }
    }
  }
  return { receive, saveFolder: folders.saveFolder };
}
