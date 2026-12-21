import { t, uiHtml } from './i18n';
import { actionIcon, fileIcon, folderIcon } from './workspace-icons';

type Packet = { type: string; [key: string]: any };
type Entry = { path: string; name: string; directory: boolean; link: boolean };
type Root = { id: string; path: string; favorite: boolean };
type Listing = { entries: Entry[]; error: string };
class Branch {
  expanded = new Set<string>();
  cache = new Map<string, Listing>();
  pending = new Map<string, string>();
  constructor(public root: Root) {}
}
const key = (path: string) => path.replaceAll('/', '\\').replace(/\\$/, '').toLowerCase();
const equal = (a: string, b: string) => key(a) === key(b);
const basename = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

export function installFolderTree(files: HTMLElement, send: (p: Packet) => void, fileLabel: (name: string) => HTMLElement, show: () => void) {
  const command = (name: string, path = '') => send({ type: 'command', name, path });
  files.innerHTML = uiHtml(
    '<div class="folder-actions">' +
    '<button data-folder="registerFolder" title="폴더 등록">' + actionIcon('plus') + '폴더 등록</button>' +
    '<button data-folder="refresh" title="새로고침" aria-label="새로고침">' + actionIcon('refresh') + '</button>' +
    '<button data-folder="reveal" title="현재 파일 위치" aria-label="현재 파일 위치">' + actionIcon('reveal') + '</button></div>' +
    '<div class="folder-tree" role="tree" aria-label="프로젝트 파일"></div>');
  const tree = files.querySelector<HTMLElement>('.folder-tree')!;
  const branches = new Map<string, Branch>();
  let currentPath = '', selectedPath = '', currentId = '', menu = '';
  let target: { id: string; path: string } | undefined;

  const revealButton = files.querySelector<HTMLButtonElement>('[data-folder=reveal]')!;
  function updateReveal() {
    const path = key(currentPath);
    const owner = [...branches.values()].find(b => path.startsWith(key(b.root.path) + '\\'));
    revealButton.disabled = !owner;
    revealButton.title = t(!currentPath || owner ? '현재 파일 위치' : '등록된 폴더 밖의 파일입니다.');
    revealButton.onclick = owner ? () => reveal(owner, currentPath, false) : null;
  }
  function request(branch: Branch, path: string) {
    if (branch.pending.has(path)) return;
    const requestId = crypto.randomUUID();
    branch.pending.set(path, requestId);
    send({ type: 'listFolder', rootId: branch.root.id, path, requestId });
  }
  function reset() {
    for (const branch of branches.values()) { branch.cache.clear(); branch.pending.clear(); }
    render();
  }
  function reveal(branch: Branch, path: string, directory: boolean) {
    const base = key(branch.root.path);
    let dest = key(path);
    if (!directory) dest = dest.slice(0, dest.lastIndexOf('\\'));
    if (dest !== base && !dest.startsWith(base + '\\')) return;
    while (dest.length >= base.length) {
      branch.expanded.add(dest);
      if (dest === base) break;
      dest = dest.slice(0, dest.lastIndexOf('\\'));
    }
    target = { id: branch.root.id, path };
    selectedPath = equal(path, branch.root.path) ? '' : path;
    menu = '';
    render();
  }
  files.querySelector<HTMLButtonElement>('[data-folder=registerFolder]')!.onclick = () => command('registerFolder');
  files.querySelector<HTMLButtonElement>('[data-folder=refresh]')!.onclick = reset;

  function control(title: string, css: string, click: () => void, icon?: Parameters<typeof actionIcon>[0]) {
    const b = document.createElement('button');
    b.className = css; b.title = title; b.setAttribute('aria-label', title); b.onclick = click;
    if (icon) b.innerHTML = actionIcon(icon);
    else b.textContent = title;
    return b;
  }
  function message(text: string) {
    const p = document.createElement('p'); p.className = 'folder-message'; p.textContent = text; tree.append(p);
  }
  function rootRow(branch: Branch, duplicate: boolean) {
    const { id, path, favorite } = branch.root, open = branch.expanded.has(key(path));
    const row = document.createElement('div');
    row.className = 'root-row';
    row.classList.toggle('favorite-row', favorite);
    row.dataset.rootId = id;
    const title = control(path, 'root-name', () => {
      if (!open) reveal(branch, path, true);
      else { branch.expanded.delete(key(path)); target = undefined; render(); }
    });
    title.innerHTML = actionIcon(open ? 'down' : 'next');
    title.setAttribute('aria-expanded', String(open));
    title.dataset.path = path;
    title.dataset.rootId = id;
    title.onkeydown = e => {
      if (e.key === 'ArrowLeft' && open || e.key === 'ArrowRight' && !open) { e.preventDefault(); title.click(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 'c') { e.preventDefault(); command('copySelectedPath', path); }
    };
    title.oncontextmenu = e => { e.preventDefault(); command('copySelectedPath', path); };
    title.append(folderIcon(open, false));
    const label = document.createElement('span'); label.className = 'folder-name'; label.textContent = basename(path);
    title.append(label);
    if (duplicate) {
      const hint = document.createElement('small');
      hint.textContent = basename(path.replace(/[\\/]$/, '').replace(/[\\/][^\\/]+$/, ''));
      title.append(hint);
    }
    const star = control(t(favorite ? '즐겨찾기 해제' : '즐겨찾기 등록'), 'root-star', () => command('toggleFavorite', id), 'star');
    star.setAttribute('aria-pressed', String(favorite));
    const more = control(t('더 보기'), 'root-more', () => {
      menu = menu === id ? '' : id;
      render();
      if (menu) tree.querySelector<HTMLButtonElement>('.root-options button')?.focus();
    }, 'more');
    more.setAttribute('aria-expanded', String(menu === id));
    row.append(title, star, more);
    tree.append(row);
    if (menu === id) {
      const options = document.createElement('div');
      options.className = 'root-options';
      options.append(control(t('전체 경로 복사'), '', () => { menu = ''; command('copySelectedPath', path); render(); }),
        control(t('등록 해제'), '', () => { menu = ''; command('unregisterFolder', id); }));
      tree.append(options);
    }
  }
  function closeOptions() {
    if (!menu) return;
    const more = tree.querySelector<HTMLButtonElement>('.root-more[aria-expanded=true]');
    const focused = tree.querySelector('.root-options')?.contains(document.activeElement);
    menu = '';
    tree.querySelector('.root-options')?.remove();
    more?.setAttribute('aria-expanded', 'false');
    if (focused) more?.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', e => {
    if (menu && !(e.target as Element).closest('.root-options,.root-more')) closeOptions();
  });
  tree.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu) { e.preventDefault(); closeOptions(); }
    const active = e.target as HTMLElement;
    if (!active.dataset.path || !['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const rows = [...tree.querySelectorAll<HTMLElement>('[data-path]')];
    const i = rows.indexOf(active);
    rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  });
  function render() {
    const active = document.activeElement as HTMLElement;
    const focused = active?.dataset.path;
    const focusedRoot = active?.closest<HTMLElement>('.root-row');
    const scroll = tree.scrollTop;
    tree.replaceChildren();
    const add = (branch: Branch, path: string, depth: number) => {
      const data = branch.cache.get(path);
      if (!data) { request(branch, path); message(t('읽는 중…')); return; }
      const before = tree.childElementCount;
      for (const entry of data.entries) {
        const row = document.createElement('div'); row.className = 'file-tree-row'; row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(depth + 1)); row.tabIndex = 0; row.dataset.path = entry.path; row.title = entry.path;
        row.style.paddingLeft = `${17 + depth * 15}px`;
        row.setAttribute('aria-selected', String(equal(selectedPath || currentPath, entry.path)));
        row.classList.toggle('current-file', equal(currentPath, entry.path));
        row.setAttribute('aria-label', entry.name);
        row.dataset.rootId = branch.root.id;
        const open = branch.expanded.has(key(entry.path));
        const caret = document.createElement('span'); caret.className = 'file-caret'; caret.setAttribute('aria-hidden', 'true');
        const icon = entry.directory ? folderIcon(open, entry.link) : fileIcon(entry.name);
        const label = entry.directory ? document.createElement('span') : fileLabel(entry.name);
        if (entry.directory) { label.className = 'folder-name'; label.textContent = entry.name; }
        row.append(caret, icon, label);
        const toggle = () => {
          if (!entry.directory || entry.link) return;
          target = undefined;
          if (open) branch.expanded.delete(key(entry.path));
          else { branch.expanded.add(key(entry.path)); request(branch, entry.path); }
          render();
        };
        if (entry.directory && !entry.link) {
          row.setAttribute('aria-expanded', String(open));
          caret.innerHTML = actionIcon('next');
          caret.onclick = e => { e.stopPropagation(); row.focus(); toggle(); };
          caret.ondblclick = e => e.stopPropagation();
        } else if (entry.directory && entry.link) {
          row.title += '\n' + t('연결 폴더는 순환 탐색 방지를 위해 펼치지 않습니다.');
        }
        const activate = () => { if (entry.directory) toggle(); else command('openPath', entry.path); };
        row.onclick = () => { selectedPath = entry.path; tree.querySelectorAll<HTMLElement>('.file-tree-row').forEach(r => r.setAttribute('aria-selected', String(r === row))); };
        row.ondblclick = activate; row.oncontextmenu = e => { e.preventDefault(); command('copySelectedPath', entry.path); };
        row.onkeydown = e => {
          if (e.key === 'Enter') { e.preventDefault(); activate(); }
          else if (e.ctrlKey && e.key.toLowerCase() === 'c') { e.preventDefault(); command('copySelectedPath', entry.path); }
          else if (e.key === 'ArrowRight' && entry.directory && !open || e.key === 'ArrowLeft' && open) { e.preventDefault(); toggle(); }
        };
        tree.append(row); if (entry.directory && open && !entry.link) add(branch, entry.path, depth + 1);
      }
      if (data.error) message(data.error);
      else if (before === tree.childElementCount && depth === 0) message(t('표시할 파일이 없습니다.'));
    };
    const registered = [...branches.values()];
    const duplicate = (b: Branch) => registered.some(other => other !== b && equal(basename(other.root.path), basename(b.root.path)));
    const drawRoot = (b: Branch) => {
      rootRow(b, duplicate(b));
      if (b.expanded.has(key(b.root.path))) add(b, b.root.path, 0);
    };
    // Keep the registry order intact so unstarred roots return to their original position.
    for (const branch of registered) if (branch.root.favorite) drawRoot(branch);
    for (const branch of registered) if (!branch.root.favorite) drawRoot(branch);
    if (!branches.size) message(t('폴더를 등록해 프로젝트 파일을 탐색하세요.'));
    tree.scrollTop = scroll;
    const locate = (id: string, path: string) => [...tree.querySelectorAll<HTMLElement>('[data-path]')]
      .find(r => r.dataset.rootId === id && equal(r.dataset.path!, path));
    if (focused) locate(active.dataset.rootId!, focused)?.focus({ preventScroll: true });
    else if (focusedRoot) {
      const row = [...tree.querySelectorAll<HTMLElement>('.root-row')]
        .find(r => r.dataset.rootId === focusedRoot.dataset.rootId);
      const moved = row && row.className !== focusedRoot.className;
      row?.querySelector<HTMLElement>('.' + active.className)?.focus({ preventScroll: true });
      if (moved) row.scrollIntoView({ block: 'nearest' });
    }
    if (target) {
      const row = locate(target.id, target.path);
      if (row) { row.focus({ preventScroll: true }); row.scrollIntoView({ block: 'nearest' }); target = undefined; }
      else if (!branches.get(target.id)?.pending.size) target = undefined;
    }
  }
  updateReveal();
  render();
  return (packet: Packet) => {
    if (packet.type === 'hostState') {
      const changed = currentId !== packet.documentId || !equal(currentPath, packet.path ?? '');
      currentId = packet.documentId; currentPath = packet.path ?? '';
      if (!changed) return;
      selectedPath = ''; target = undefined;
      updateReveal();
      tree.querySelectorAll<HTMLElement>('.file-tree-row').forEach(row => {
        const current = equal(row.dataset.path!, currentPath);
        row.classList.toggle('current-file', current);
        row.setAttribute('aria-selected', String(current));
      });
    } else if (packet.type === 'folderRegistry') {
      const roots: Root[] = packet.roots;
      if (roots.length && !branches.size) show();
      for (const id of branches.keys()) if (!roots.some(r => r.id === id)) branches.delete(id);
      for (const root of roots) {
        const branch = branches.get(root.id);
        if (branch && branch.root.path === root.path) branch.root = root;
        else branches.set(root.id, new Branch(root));
      }
      updateReveal();
      render();
    } else if (packet.type === 'folderRoot') {
      const branch = branches.get(packet.rootId);
      if (branch) { show(); reveal(branch, packet.target ?? branch.root.path, true); }
    } else if (packet.type === 'folderEntries') {
      const branch = branches.get(packet.rootId);
      if (!branch || !equal(packet.root, branch.root.path) || branch.pending.get(packet.path) !== packet.requestId) return;
      branch.pending.delete(packet.path);
      branch.cache.set(packet.path, { entries: packet.entries, error: packet.error });
      render();
    }
  };
}
