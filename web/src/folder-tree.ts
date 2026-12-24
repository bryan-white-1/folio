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
const parent = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
const basename = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

export function installFolderTree(files: HTMLElement, send: (p: Packet) => void, fileLabel: (name: string) => HTMLElement, show: () => void) {
  const command = (name: string, path = '') => send({ type: 'command', name, path });
  files.innerHTML = uiHtml(
    '<div class="folder-actions">' +
    '<button data-folder="registerFolder" title="폴더 등록">' + actionIcon('plus') + '폴더 등록</button>' +
    '<button data-folder="refresh" title="새로고침" aria-label="새로고침">' + actionIcon('refresh') + '</button>' +
    '<button data-folder="reveal" title="현재 파일 위치" aria-label="현재 파일 위치">' + actionIcon('reveal') + '</button></div>' +
    '<div class="folder-tree" role="tree" aria-multiselectable="true" aria-label="프로젝트 파일"></div>');
  const tree = files.querySelector<HTMLElement>('.folder-tree')!;
  const branches = new Map<string, Branch>();
  let currentPath = '', currentId = '';
  let selection: { path: string; folder: string } | undefined;
  let target: { id: string; path: string; focus: boolean } | undefined;
  const picked = new Set<string>();
  let anchor = '';
  const count = document.createElement('div');
  count.className = 'file-selection-count'; count.setAttribute('role', 'status'); count.hidden = true;
  files.append(count);
  function clearPicked() { picked.clear(); anchor = ''; }
  function pick(row: HTMLElement, modifiers?: { ctrlKey: boolean; shiftKey: boolean }) {
    const path = row.dataset.path!, folder = row.dataset.folder!;
    target = undefined;
    if (row.dataset.kind !== 'file' || !selection || !equal(selection.folder, folder)) clearPicked();
    if (row.dataset.kind === 'file') {
      const id = key(path);
      if (modifiers?.shiftKey && anchor) {
        const siblings = [...tree.querySelectorAll<HTMLElement>('[data-kind=file]')]
          .filter(r => equal(r.dataset.folder!, folder)).map(r => key(r.dataset.path!));
        const start = siblings.indexOf(anchor), end = siblings.indexOf(id);
        if (!modifiers.ctrlKey) picked.clear();
        if (start < 0) picked.add(id);
        else siblings.slice(Math.min(start, end), Math.max(start, end) + 1).forEach(k => picked.add(k));
      } else {
        if (!modifiers?.ctrlKey) picked.clear();
        if (!picked.delete(id)) picked.add(id);
        anchor = id;
      }
    }
    selection = { path: row.dataset.kind === 'file' && !picked.size ? '' : path, folder };
    updateSelection();
  }

  const revealButton = files.querySelector<HTMLButtonElement>('[data-folder=reveal]')!;
  function ownerOf(path: string) {
    const value = key(path);
    return [...branches.values()].find(b => value === key(b.root.path) || value.startsWith(key(b.root.path) + '\\'));
  }
  function updateSelection() {
    const selected = selection?.path ?? currentPath;
    tree.querySelectorAll<HTMLElement>('.root-name').forEach(row => {
      row.setAttribute('aria-current', String(equal(selected, row.dataset.path!)));
    });
    tree.querySelectorAll<HTMLElement>('.file-tree-row').forEach(row => {
      row.classList.toggle('current-file', equal(currentPath, row.dataset.path!));
      row.setAttribute('aria-selected', String(picked.size ? picked.has(key(row.dataset.path!)) : equal(selected, row.dataset.path!)));
    });
    count.hidden = picked.size < 2;
    count.textContent = t('선택한 파일') + ' · ' + picked.size;
  }
  function updateReveal() {
    const owner = ownerOf(currentPath);
    revealButton.disabled = !owner;
    revealButton.title = t(!currentPath || owner ? '현재 파일 위치' : '등록된 폴더 밖의 파일입니다.');
    revealButton.onclick = owner ? () => reveal(owner, currentPath, false) : null;
  }
  function request(branch: Branch, path: string) {
    if (branch.pending.has(key(path))) return;
    const requestId = crypto.randomUUID();
    branch.pending.set(key(path), requestId);
    send({ type: 'listFolder', rootId: branch.root.id, path, requestId });
  }
  function reset() {
    clearPicked();
    for (const branch of branches.values()) { branch.cache.clear(); branch.pending.clear(); }
    render();
  }
  function reveal(branch: Branch, path: string, directory: boolean, refresh = false) {
    const base = key(branch.root.path);
    let dest = key(path);
    if (!directory) dest = dest.slice(0, dest.lastIndexOf('\\'));
    if (dest !== base && !dest.startsWith(base + '\\')) return;
    let child = '';
    while (dest.length >= base.length) {
      // The save dialog can create a folder that isn't in its parent's cached listing yet.
      if (refresh && (!child || !branch.cache.get(dest)?.entries.some(e => e.directory && key(e.path) === child))) {
        branch.cache.delete(dest);
        branch.pending.delete(dest);
      }
      branch.expanded.add(dest);
      if (dest === base) break;
      child = dest;
      dest = dest.slice(0, dest.lastIndexOf('\\'));
    }
    clearPicked();
    target = { id: branch.root.id, path, focus: !refresh };
    selection = { path, folder: directory ? path : parent(path) };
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
  const favoriteLabel = (favorite: boolean) => t(favorite ? '즐겨찾기 해제' : '즐겨찾기 등록');
  function rootRow(branch: Branch, duplicate: boolean) {
    const { id, path, favorite } = branch.root, open = branch.expanded.has(key(path));
    const row = document.createElement('div');
    row.className = 'root-row';
    row.classList.toggle('favorite-row', favorite);
    row.dataset.rootId = id;
    const title = control(path, 'root-name', () => {
      if (!open) reveal(branch, path, true);
      else { pick(title); branch.expanded.delete(key(path)); render(); }
    });
    title.innerHTML = actionIcon(open ? 'down' : 'next');
    title.setAttribute('aria-expanded', String(open));
    title.setAttribute('aria-current', String(equal(selection?.path ?? currentPath, path)));
    title.dataset.path = path;
    title.dataset.kind = 'root';
    title.dataset.folder = path;
    title.dataset.rootId = id;
    title.onkeydown = e => {
      if (e.key === 'ArrowLeft' && open || e.key === 'ArrowRight' && !open) { e.preventDefault(); title.click(); }
    };
    title.append(folderIcon(open, false));
    const label = document.createElement('span'); label.className = 'folder-name'; label.textContent = basename(path);
    title.append(label);
    if (duplicate) {
      const hint = document.createElement('small');
      hint.textContent = basename(path.replace(/[\\/]$/, '').replace(/[\\/][^\\/]+$/, ''));
      title.append(hint);
    }
    const star = control(favoriteLabel(favorite), 'root-star', () => command('toggleFavorite', id), 'star');
    star.setAttribute('aria-pressed', String(favorite));
    row.append(title, star);
    tree.append(row);
  }
  let popup: HTMLElement | undefined;
  function closePopup() { popup?.remove(); popup = undefined; }
  function perform(row: HTMLElement, action: string) {
    const { rootId, path, folder, kind } = row.dataset;
    const paths = kind === 'file' && picked.has(key(path!)) && action !== 'explore'
      ? [...tree.querySelectorAll<HTMLElement>('[data-kind=file][aria-selected=true]')].map(r => r.dataset.path!)
      : [path!];
    if (action === 'path') command('copySelectedPath', paths.join('\r\n'));
    else if (action === 'explore' && kind === 'root') command('openFolderInExplorer', rootId);
    else if (kind === 'root' && (action === 'toggleFavorite' || action === 'unregisterFolder')) command(action, rootId);
    else send({ type: 'fileAction', rootId, folder, action, names: kind === 'file' && action !== 'paste' ? paths.map(basename) : [] });
  }
  function showPopup(row: HTMLElement, x: number, y: number) {
    closePopup();
    row.focus({ preventScroll: true });
    if (!picked.has(key(row.dataset.path!))) pick(row);
    const panel = document.createElement('div');
    popup = panel; panel.className = 'file-actions-menu'; panel.setAttribute('role', 'menu');
    const item = (label: string, action: string, shortcut = '') => {
      const button = control(label, action, () => { closePopup(); row.focus({ preventScroll: true }); perform(row, action); });
      button.setAttribute('role', 'menuitem');
      if (shortcut) { const kbd = document.createElement('kbd'); kbd.textContent = shortcut; button.append(kbd); }
      panel.append(button);
    };
    const kind = row.dataset.kind;
    if (kind === 'root') {
      const { favorite } = branches.get(row.dataset.rootId!)!.root;
      item(t('탐색기에서 열기'), 'explore');
      item(t('전체 경로 복사'), 'path', 'Ctrl+Shift+C');
      item(t('여기에 붙여넣기'), 'paste', 'Ctrl+V');
      panel.append(document.createElement('hr'));
      item(favoriteLabel(favorite), 'toggleFavorite');
      panel.append(document.createElement('hr'));
      item(t('폴더 등록 해제'), 'unregisterFolder');
    } else {
      if (kind === 'file') item(t('파일 복사'), 'copy', 'Ctrl+C');
      if (kind !== 'link') item(t('여기에 붙여넣기'), 'paste', 'Ctrl+V');
      item(t('전체 경로 복사'), 'path', 'Ctrl+Shift+C');
      if (kind !== 'link') item(kind === 'file' ? t('탐색기에서 표시') : t('탐색기에서 열기'), 'explore');
      if (kind === 'file') item(t('휴지통으로 이동'), 'recycle', 'Delete');
    }
    panel.onkeydown = e => {
      const buttons = [...panel.querySelectorAll('button')];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape' || e.key === 'Tab') { closePopup(); row.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
        buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    document.body.append(panel);
    panel.style.left = Math.max(4, Math.min(x, innerWidth - panel.offsetWidth - 6)) + 'px';
    panel.style.top = Math.max(4, Math.min(y, innerHeight - panel.offsetHeight - 6)) + 'px';
    panel.querySelector('button')?.focus();
  }
  function menuRow(target: Element) {
    return target.closest<HTMLElement>('[data-kind]') ?? target.closest('.root-row')?.querySelector<HTMLElement>('.root-name');
  }
  tree.addEventListener('contextmenu', e => {
    const row = menuRow(e.target as Element);
    if (row) { e.preventDefault(); showPopup(row, e.clientX, e.clientY); }
  });
  window.addEventListener('blur', closePopup);
  window.addEventListener('resize', closePopup);
  document.addEventListener('pointerdown', e => {
    if (!popup?.contains(e.target as Node)) closePopup();
  });
  tree.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey) return;
    const active = e.target as HTMLElement;
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      const row = menuRow(active);
      if (!row) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect(); showPopup(row, rect.left + 20, rect.bottom); return;
    }
    const kind = active.dataset.kind;
    if (!kind) return;
    const letter = e.key.toLowerCase();
    const action = e.ctrlKey && letter === 'c' ? (e.shiftKey || kind !== 'file' ? 'path' : 'copy')
      : e.ctrlKey && !e.shiftKey && letter === 'v' && kind !== 'link' ? 'paste'
      : !e.shiftKey && !e.ctrlKey && e.key === 'Delete' && kind === 'file' ? 'recycle' : '';
    if (action) {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      if (kind === 'file' && !picked.has(key(active.dataset.path!)) && action !== 'paste') {
        if (picked.size && selection && equal(selection.folder, active.dataset.folder!)) {
          const selected = tree.querySelector<HTMLElement>('[data-kind=file][aria-selected=true]');
          if (selected) perform(selected, action);
          return;
        }
        if (action === 'recycle' && active.getAttribute('aria-selected') !== 'true') return;
        pick(active);
      }
      perform(active, action); return;
    }
    if (!active.dataset.path || !['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const rows = [...tree.querySelectorAll<HTMLElement>('[data-path]')];
    const i = rows.indexOf(active);
    const next = rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) { next.focus(); pick(next, { ctrlKey: false, shiftKey: e.shiftKey }); }
  });
  function render() {
    closePopup();
    const active = document.activeElement as HTMLElement;
    const focused = active?.dataset.path;
    const focusedRoot = active?.closest<HTMLElement>('.root-row');
    const scroll = tree.scrollTop;
    tree.replaceChildren();
    const add = (branch: Branch, path: string, depth: number) => {
      const data = branch.cache.get(key(path));
      if (!data) { request(branch, path); message(t('읽는 중…')); return; }
      const before = tree.childElementCount;
      for (const entry of data.entries) {
        const row = document.createElement('div'); row.className = 'file-tree-row'; row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(depth + 1)); row.tabIndex = 0; row.dataset.path = entry.path; row.title = entry.path;
        row.style.paddingLeft = `${17 + depth * 15}px`;
        row.setAttribute('aria-label', entry.name);
        row.dataset.rootId = branch.root.id;
        row.dataset.kind = entry.link ? 'link' : entry.directory ? 'folder' : 'file';
        row.dataset.folder = entry.directory ? entry.path : path;
        const open = branch.expanded.has(key(entry.path));
        const caret = document.createElement('span'); caret.className = 'file-caret'; caret.setAttribute('aria-hidden', 'true');
        const icon = entry.directory ? folderIcon(open, entry.link) : fileIcon(entry.name);
        const label = entry.directory ? document.createElement('span') : fileLabel(entry.name);
        if (entry.directory) { label.className = 'folder-name'; label.textContent = entry.name; }
        row.append(caret, icon, label);
        const toggle = () => {
          if (!entry.directory || entry.link) return;
          pick(row);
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
        row.onclick = e => pick(row, e);
        row.ondblclick = activate;
        row.onkeydown = e => {
          if (e.key === 'Enter') { e.preventDefault(); activate(); }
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
    updateSelection();
    if (!branches.size) message(t('폴더를 등록해 프로젝트 파일을 탐색하세요.'));
    tree.scrollTop = scroll;
    const locate = (id: string, path: string) => [...tree.querySelectorAll<HTMLElement>('[data-path]')]
      .find(r => r.dataset.rootId === id && equal(r.dataset.path!, path));
    if (focusedRoot) {
      const row = [...tree.querySelectorAll<HTMLElement>('.root-row')]
        .find(r => r.dataset.rootId === focusedRoot.dataset.rootId);
      const moved = row && row.className !== focusedRoot.className;
      row?.querySelector<HTMLElement>('.' + active.className)?.focus({ preventScroll: true });
      if (moved) row.scrollIntoView({ block: 'nearest' });
    } else if (focused) locate(active.dataset.rootId!, focused)?.focus({ preventScroll: true });
    if (target) {
      const row = locate(target.id, target.path);
      if (row) {
        if (target.focus) row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
        target = undefined;
      }
      else if (!branches.get(target.id)?.pending.size) target = undefined;
    }
  }
  updateReveal();
  render();
  function receive(packet: Packet) {
    if (packet.type === 'hostState') {
      const changed = currentId !== packet.documentId || !equal(currentPath, packet.path ?? '');
      const previousPath = currentPath;
      currentId = packet.documentId; currentPath = packet.path ?? '';
      if (!changed) return;
      clearPicked();
      if (currentPath) selection = undefined;
      else if (!selection && ownerOf(previousPath)) selection = { path: previousPath, folder: parent(previousPath) };
      if (target && !equal(target.path, currentPath)) target = undefined;
      updateReveal();
      updateSelection();
    } else if (packet.type === 'saved' && packet.path && packet.documentId === currentId) {
      const branch = ownerOf(packet.path);
      if (branch) reveal(branch, packet.path, false, true);
    } else if (packet.type === 'folderRegistry') {
      const roots: Root[] = packet.roots;
      if (roots.length && !branches.size) show();
      for (const id of branches.keys()) if (!roots.some(r => r.id === id)) branches.delete(id);
      for (const root of roots) {
        const branch = branches.get(root.id);
        if (branch && branch.root.path === root.path) branch.root = root;
        else branches.set(root.id, new Branch(root));
      }
      if (selection && !ownerOf(selection.folder)) { selection = undefined; clearPicked(); }
      updateReveal();
      render();
    } else if (packet.type === 'folderRoot') {
      const branch = branches.get(packet.rootId);
      if (branch) {
        show();
        reveal(branch, packet.target ?? branch.root.path, true);
        if (ownerOf(currentPath) === branch) { selection = undefined; updateSelection(); }
      }
    } else if (packet.type === 'refreshFolders') {
      // Keep visible rows and their original path casing until the new listings arrive.
      const open = [...tree.querySelectorAll<HTMLElement>('[data-path][aria-expanded=true]')];
      for (const branch of branches.values()) {
        const paths = open.filter(row => row.dataset.rootId === branch.root.id).map(row => row.dataset.path!);
        const visible = new Set(paths.map(key));
        for (const path of branch.cache.keys()) if (!visible.has(path)) branch.cache.delete(path);
        branch.pending.clear();
        for (const path of paths) request(branch, path);
      }
    } else if (packet.type === 'fileResult') {
      const branch = branches.get(packet.rootId);
      if (!branch) return;
      const folder = packet.folder;
      branch.pending.delete(key(folder));
      if (packet.paths.length) {
        reveal(branch, folder, true);
        if (!packet.deleted) {
          for (const path of packet.paths) picked.add(key(path));
          const path = packet.paths[0];
          selection = { path, folder }; anchor = key(path);
          target = { id: branch.root.id, path, focus: true };
        }
      }
      request(branch, folder);
    } else if (packet.type === 'folderEntries') {
      const branch = branches.get(packet.rootId);
      const path = key(packet.path);
      if (!branch || !equal(packet.root, branch.root.path) || branch.pending.get(path) !== packet.requestId) return;
      branch.pending.delete(path);
      branch.cache.set(path, { entries: packet.entries, error: packet.error });
      const missing = (p: string) => equal(parent(p), packet.path) && !equal(p, packet.path)
        && !packet.entries.some((entry: Entry) => equal(entry.path, p));
      if (selection && missing(selection.folder)) {
        clearPicked(); selection = { path: packet.path, folder: packet.path };
      }
      if (selection && equal(selection.folder, packet.path) && picked.size) {
        const live = new Set<string>(packet.entries.filter((e: Entry) => !e.directory && !e.link).map((e: Entry) => key(e.path)));
        for (const k of picked) if (!live.has(k)) picked.delete(k);
        if (!picked.size) selection = { path: packet.path, folder: packet.path };
      }
      render();
    }
  }
  return { receive, saveFolder: () => selection?.folder };
}
