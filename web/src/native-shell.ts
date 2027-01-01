import { actionIcon, fileIcon, folderIcon } from './workspace-icons';
import { t, tr, uiHtml } from './i18n';
import { defaultFontFamily, fontFamilies, validFontFamily } from './font-settings';
import './native-shell.css';
import { installWorkspace } from './workspace';

type Packet = { type: string; [key: string]: any };
type Bridge = { postMessage(packet: unknown): void; addEventListener(type: string, listener: (event: MessageEvent<Packet>) => void): void };
type Heading = { id: string; parentId: string | null; label: string; depth: number };
const defaultBodyFontSize = 14;

// Win32 shell only. The existing editor and legacy WinUI host keep their protocol.
export function installNativeShell(bridge: Bridge | undefined, exportPlain: () => Promise<void>) {
  if (!bridge || new URLSearchParams(location.search).get('native') !== '1') return;
  const root = document.documentElement;
  root.dataset.nativeShell = 'true';
  const app = document.getElementById('app')!;
  const shell = document.createElement('div'); shell.id = 'native-shell';
  const item = (name: string, icon: Parameters<typeof actionIcon>[0] | SVGElement, label: string, hint = '') =>
    `<button role="menuitem" data-host-command="${name}">${typeof icon === 'string' ? actionIcon(icon) : icon.outerHTML}<span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</button>`;
  shell.innerHTML = uiHtml(`
    <header class="host-bar">
      <div class="host-mast">
        <button class="host-brand" id="host-open-options" aria-label="파일 메뉴" title="파일 메뉴" aria-haspopup="menu" aria-controls="host-open-menu" aria-expanded="false">
          <span>f.</span><b>Folio</b>${actionIcon('down')}
        </button>
        <div id="host-open-menu" class="host-popup" role="menu" aria-labelledby="host-open-options" hidden>
          ${item('new', 'plus', '새 문서', 'Ctrl+N')}
          ${item('newText', 'newText', '새 텍스트 문서')}
          ${item('open', 'folders', '열기', 'Ctrl+O')}
          ${item('registerFolder', 'plus', '폴더 등록')}
          ${item('path', 'path', '파일 전체 경로 보기 및 복사')}
          ${item('recent', 'recent', '최근 문서', 'Ctrl+Shift+O')}
        </div>
        <button id="host-sidebar-toggle" aria-label="사이드바 숨기기" title="사이드바 숨기기" aria-expanded="true">${actionIcon('sidebar')}</button>
      </div>
      <div class="host-documents">
        <button id="host-path" aria-label="파일 전체 경로 보기 및 복사">${fileIcon('.md').outerHTML}<span>시작하기.md</span></button>
        <div class="host-new">
          <button id="host-new" aria-label="＋ 새 문서" title="새 문서" aria-haspopup="menu" aria-controls="host-new-menu" aria-expanded="false">${actionIcon('plus')}</button>
          <div id="host-new-menu" class="host-popup" role="menu" aria-labelledby="host-new" hidden>
            ${item('new', fileIcon('.md'), 'Markdown (.md)', 'Ctrl+N')}
            ${item('newText', fileIcon('.txt'), '텍스트 (.txt)')}
          </div>
        </div>
      </div>
      <nav aria-label="문서 작업">
        <button id="host-format" aria-label="서식 도구" title="서식 도구" aria-expanded="false" aria-controls="host-toolbar">Aa ${actionIcon('down')}</button>
        <button id="host-open" data-host-command="open" title="열기 (Ctrl+O)" aria-label="열기">${folderIcon(true).outerHTML}</button>
        <button data-host-command="save" title="저장 (Ctrl+S)" class="primary">${actionIcon('save')}<span>저장</span></button>
        <button data-host-command="configuration" title="설정" aria-label="설정">${actionIcon('settings')}</button>
        <button id="host-more" aria-haspopup="menu" aria-controls="host-menu" aria-label="더 보기" title="더 보기" aria-expanded="false">${actionIcon('more')}</button>
      </nav>
    </header>
    <div class="host-workspace"><aside class="host-sidebar" aria-label="문서 목차"><label class="host-outline-search">${actionIcon('search')}<input id="host-filter" aria-label="목차에서 찾기" placeholder="목차에서 찾기"><span id="host-count">00</span></label><div id="host-outline" role="tree" aria-label="제목 목록"></div><p id="host-empty">제목을 쓰면 목차가 나타납니다.</p><footer><span id="host-status">편집기 준비 중…</span><small>LOCAL FIRST · 나만의 문서 공간</small></footer></aside><div id="host-grip" role="separator" tabindex="0" aria-label="목차 너비" aria-orientation="vertical" aria-valuemin="200" aria-valuemax="420" aria-valuenow="260"></div><section id="host-editor" aria-label="문서 편집 영역"></section></div>
    <div id="host-menu" class="host-popup" role="menu" aria-labelledby="host-more" hidden>
      <section role="group" aria-label="문서">
        <div class="host-group-label" aria-hidden="true">문서</div>
        ${item('newText', 'newText', '새 텍스트 문서')}
        ${item('saveAll', 'saveAll', '모두 저장')}
        ${item('saveAs', 'save', '다른 이름으로 저장', 'Ctrl+Shift+S')}
        ${item('reload', 'refresh', '디스크에서 다시 읽기')}
        ${item('image', 'image', '이미지 삽입…')}
      </section>
      <section role="group" aria-label="내보내기" class="host-exports">
        <div class="host-group-label" aria-hidden="true">내보내기</div>
        ${item('exportWord', 'export', 'Word 문서로 내보내기…', '.docx')}
        ${item('exportPlain', 'plain', '색상 제거 Markdown 내보내기', '.plain.md')}
      </section>
      <section role="group" aria-label="보기">
        <div class="host-group-label" aria-hidden="true">보기</div>
        ${item('focus', 'focus', '집중 모드 시작')}
        ${item('toggleMode', 'code', '원문으로 전환', 'Ctrl+Shift+M')}
        ${item('sidebar', 'sidebar', '사이드바 숨기기')}
        ${item('theme', 'theme', '색상 테마')}
      </section>
      <section role="group" aria-label="설정 및 도움말">
        ${item('configuration', 'settings', '설정')}
        ${item('checkUpdates', 'refresh', '업데이트 확인')}
        ${item('examples', 'book', '기본 예제')}
      </section>
    </div>`);
  document.body.append(shell); shell.querySelector('#host-editor')!.append(app);
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const moreItem = (name: string) => el('host-menu').querySelector<HTMLButtonElement>(`[data-host-command="${name}"]`)!;
  const reload = moreItem('reload');
  const toolbar = app.querySelector<HTMLElement>('.format-bar')!;
  const view = toolbar.querySelector<HTMLElement>('.format-view')!;
  const format = el('host-format');
  const sidebarToggle = el('host-sidebar-toggle');
  toolbar.id = 'host-toolbar';
  el('find').innerHTML = actionIcon('search');
  el('host-open').after(el('find'));
  for (const icon of ['bold', 'italic', 'strike', 'bullet', 'quote', 'code', 'link'] as const) {
    toolbar.querySelector(`[data-command="${icon}"]`)!.innerHTML = actionIcon(icon);
  }
  el('undo').innerHTML = actionIcon('undo');
  el('redo').innerHTML = actionIcon('redo');
  el('insert-options').innerHTML = actionIcon('more');
  el('insert-options').title = t('서식 및 삽입');
  for (const [id, icon] of [['rendered-mode', 'book'], ['source-mode', 'code']] as const) {
    const mode = el(id);
    mode.title = mode.textContent!;
    mode.setAttribute('aria-label', mode.title);
    mode.insertAdjacentHTML('afterbegin', actionIcon(icon));
  }
  let sidebarBeforeFocus = true;
  function setSidebar(visible: boolean) {
    shell.classList.toggle('host-no-sidebar', !visible);
    sidebarToggle.setAttribute('aria-expanded', String(visible));
    sidebarToggle.title = visible ? t('사이드바 숨기기') : t('사이드바 표시');
    sidebarToggle.setAttribute('aria-label', sidebarToggle.title);
  }
  function showTools(open: boolean) {
    shell.classList.toggle('host-tools-open', open);
    format.setAttribute('aria-expanded', String(open));
  }
  function toggleFocus() {
    const focus = shell.classList.toggle('host-focus');
    if (focus) sidebarBeforeFocus = !shell.classList.contains('host-no-sidebar');
    setSidebar(!focus && sidebarBeforeFocus);
    showTools(false);
    if (focus) format.after(view);
    else toolbar.append(view);
  }
  sidebarToggle.onclick = () => setSidebar(shell.classList.contains('host-no-sidebar'));
  format.onmousedown = e => e.preventDefault();
  format.onclick = e => {
    const open = !shell.classList.contains('host-tools-open');
    showTools(open);
    if (open && e.detail === 0) [...toolbar.querySelectorAll<HTMLElement>('button:enabled,select:enabled')].find(b => b.getClientRects().length)?.focus();
  };
  document.addEventListener('pointerdown', e => {
    if (shell.classList.contains('host-tools-open') && !(e.target as Element).closest('#host-format,#host-toolbar,#format-popover')) showTools(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || !shell.classList.contains('host-tools-open') ||
        document.querySelector('#format-popover:not([hidden]),dialog[open]')) return;
    e.preventDefault(); e.stopPropagation(); showTools(false); format.focus();
  }, true);
  el('heading-picker').addEventListener('folio:show-toolbar', () => {
    if (shell.classList.contains('host-focus')) showTools(true);
  });
  function updateMore() {
    reload.disabled = !path;
    moreItem('focus').querySelector('span')!.textContent = shell.classList.contains('host-focus') ? t('집중 모드 종료') : t('집중 모드 시작');
    reload.title = path ? '' : t('저장한 파일에서만 사용 가능합니다.');
    moreItem('toggleMode').querySelector('span')!.textContent = el('source-mode').getAttribute('aria-selected') === 'true' ? t('렌더링으로 전환') : t('원문으로 전환');
    moreItem('sidebar').querySelector('span')!.textContent = shell.classList.contains('host-no-sidebar') ? t('사이드바 표시') : t('사이드바 숨기기');
  }
  const send = (packet: Packet) => bridge.postMessage(packet);
  const zoomReset = document.createElement('button');
  zoomReset.id = 'host-zoom-reset';
  zoomReset.title = t('전체 화면 배율 초기화 (Ctrl+0)');
  app.querySelector('footer')!.append(zoomReset);
  let zoom = 100;
  function changeZoom(value: number) {
    const next = Math.min(150, Math.max(80, value));
    if (next === zoom) return;
    zoom = next;
    send({ type: 'hostPreferences', preferences: { WorkspaceZoom: zoom }, save: true });
  }
  zoomReset.onclick = () => changeZoom(100);
  document.addEventListener('wheel', e => {
    // Image and diagram viewports handle their own zoom before the event bubbles here.
    if (!e.ctrlKey || !e.deltaY || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    changeZoom(zoom - Math.sign(e.deltaY) * 10);
  }, { passive: false });
  document.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey || e.isComposing || document.querySelector('dialog[open]')) return;
    if (!['+', '=', '-', '0'].includes(e.key)) return;
    e.preventDefault();
    changeZoom(e.key === '0' ? 100 : zoom + (e.key === '-' ? -10 : 10));
  }, true);
  const workspace = installWorkspace(shell, send, showPath);
  const command = (name: string, extra: object = {}) => send({ type: 'command', name, ...extra });
  let preferences: Record<string, any> = {}, headings: Heading[] = [], path = '', active = '', treeKey = '';
  const collapsed = new Set<string>();
  let currentId = '';
  let modal: HTMLDialogElement | undefined;
  const dialogs: Packet[] = [];
  let localDialog: string | undefined;
  const shellReceive = (packet: Packet) => { void (window as any).folio?.receive(packet); };
  const menus = [['host-new', 'host-new-menu'], ['host-open-options', 'host-open-menu'], ['host-more', 'host-menu']] as const;
  function closeMenu(restoreFocus = false) {
    for (const [triggerId, menuId] of menus) {
      const menu = el(menuId);
      if (restoreFocus && !menu.hidden) el(triggerId).focus();
      menu.hidden = true; el(triggerId).setAttribute('aria-expanded', 'false');
    }
  }
  function menuItems(menu: HTMLElement) {
    return [...menu.querySelectorAll<HTMLButtonElement>('button:enabled')].filter(b => b.getClientRects().length);
  }
  function openMenu(triggerId: string, menuId: string, last = false) {
    closeMenu(); el(menuId).hidden = false; el(triggerId).setAttribute('aria-expanded', 'true');
    if (menuId === 'host-menu') updateMore();
    const buttons = menuItems(el(menuId));
    buttons[last ? buttons.length - 1 : 0]?.focus();
  }
  function createDialog(title: string, kind = 'local') {
    const dialog = document.createElement('dialog'); dialog.className = 'host-dialog';
    const heading = document.createElement('h2'); heading.id = 'host-dialog-title'; heading.textContent = title;
    dialog.setAttribute('aria-labelledby', heading.id); dialog.append(heading);
    const body = document.createElement('div'); body.className = 'host-dialog-body'; dialog.append(body);
    const actions = document.createElement('div'); actions.className = 'dialog-actions'; dialog.append(actions);
    document.body.append(dialog); modal = dialog; localDialog = kind;
    dialog.addEventListener('close', () => { if (modal === dialog) { modal = undefined; localDialog = undefined; } dialog.remove(); queueMicrotask(showNext); });
    const button = (label: string, action: () => void, primary = false) => { const b = document.createElement('button'); b.textContent = label; if (primary) b.className = 'primary'; b.onclick = action; actions.append(b); return b; };
    return { dialog, body, button };
  }
  function showNext() {
    if (modal || !dialogs.length) return;
    const p = dialogs.shift()!;
    const files: { name: string; folder: string; tab: number }[] | undefined = p.exitDocuments;
    const d = createDialog(files ? tr`문서 ${files.length}개의 변경 내용을 저장할까요?` : p.title, 'host');
    if (files) {
      d.dialog.classList.add('host-exit-dialog');
      const list = document.createElement('ul');
      list.tabIndex = 0;
      list.setAttribute('aria-labelledby', 'host-dialog-title');
      for (const file of files) {
        const row = document.createElement('li');
        const name = document.createElement('b'); name.textContent = file.name;
        const folder = document.createElement('span');
        folder.textContent = file.folder || tr`새 문서 · 탭 ${file.tab}`;
        row.append(fileIcon(file.name), name, folder); list.append(row);
      }
      d.body.append(list);
    }
    const text = document.createElement('p'); text.textContent = p.message; d.body.append(text);
    text.id = 'host-dialog-message'; d.dialog.setAttribute('aria-describedby', text.id);
    let answered = false;
    const answer = (choice: number) => { if (answered) return; answered = true; send({ type: 'hostDialogResult', id: p.id, choice }); d.dialog.close(); };
    if (files) {
      d.button(p.buttons[1], () => answer(1));
      d.button(p.buttons[2], () => answer(2));
      d.button(p.buttons[0], () => answer(0), true).autofocus = true;
    } else p.buttons.forEach((label: string, i: number) => d.button(label, () => answer(i), i === 0));
    d.dialog.addEventListener('cancel', e => { e.preventDefault(); answer(-1); }); d.dialog.showModal();
  }
  function recent() {
    if (modal) return;
    const d = createDialog(t('최근 문서')); d.dialog.classList.add('host-recent-dialog');
    const search = document.createElement('input'); search.placeholder = t('파일명 또는 폴더 경로로 찾기'); search.setAttribute('aria-label', t('최근 문서 검색'));
    const count = document.createElement('p'); count.className = 'host-muted';
    const list = document.createElement('div'); list.className = 'host-recent-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', t('최근 문서 목록'));
    d.body.append(search, count, list); let selected = '';
    const open = () => { if (!selected) return; d.dialog.close(); command('openPath', { path: selected }); };
    d.button(t('닫기'), () => d.dialog.close()); const choose = d.button(t('열기'), open, true); choose.disabled = true;
    function filter() {
      list.replaceChildren(); selected = ''; choose.disabled = true;
      const paths = (preferences.RecentFiles ?? []).filter((p: string) => p.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()));
      count.textContent = paths.length ? tr`${paths.length}개 문서` : t('최근 문서가 없습니다.');
      paths.forEach((p: string) => { const row = document.createElement('button'); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', 'false');
        const name = document.createElement('b'); name.textContent = p.split(/[\\/]/).at(-1)!;
        const full = document.createElement('span'); full.textContent = p;
        row.append(fileIcon(name.textContent), name, full);
        row.onclick = () => { selected = p; choose.disabled = false; list.querySelectorAll('[aria-selected]').forEach(x => x.setAttribute('aria-selected', String(x === row))); };
        row.ondblclick = () => { selected = p; open(); }; row.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); selected = p; open(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling as HTMLElement)?.dispatchEvent(new MouseEvent('click')); ((e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null)?.focus(); } }; list.append(row);
      });
    }
    search.oninput = () => { filter(); if (search.value.trim()) list.querySelector('button')?.click(); }; search.onkeydown = e => { if (e.key === 'ArrowDown' && !e.isComposing) { e.preventDefault(); const first = list.querySelector('button'); first?.click(); first?.focus(); } if (e.key === 'Enter' && selected && !e.isComposing) { e.preventDefault(); open(); } };
    filter(); d.dialog.showModal(); search.focus();
  }
  function chooseTheme() {
    if (modal) return;
    const current = root.dataset.theme ?? 'light';
    const d = createDialog(t('색상 테마'));
    d.body.classList.add('theme-choices');
    for (const [id, label] of [['light', 'Green'], ['white', 'White'], ['explorer', 'Explorer Light'],
      ['sky', 'Sky Blue'], ['paper', 'Paper'], ['lavender', 'Lavender'], ['dark', 'Dark']]) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.setAttribute('aria-pressed', String(id === current));
      const sample = document.createElement('span');
      sample.className = 'theme-sample';
      sample.dataset.theme = id;
      sample.setAttribute('aria-hidden', 'true');
      choice.append(sample, label);
      choice.onclick = () => {
        send({ type: 'hostPreferences', preferences: { Theme: id }, save: true });
        d.dialog.close();
      };
      d.body.append(choice);
    }
    d.button(t('취소'), () => d.dialog.close());
    d.dialog.showModal();
    d.body.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
  }
  let updatesHidden = false;
  function showUpdate(p: Packet) {
    const { state, latest, current, installed, trusted } = p;
    const badge = el('host-more');
    badge.classList.toggle('update-pending', !!latest);
    const item = moreItem('checkUpdates');
    item.querySelector('small')?.remove();
    if (latest) {
      const tag = document.createElement('small');
      tag.textContent = 'v' + latest;
      item.append(tag);
    }
    if (p.automatic || updatesHidden || (modal && localDialog !== 'update')) {
      if (state === 'available' || state === 'ready')
        shellReceive({ type: 'toast', message: t('새 버전이 있습니다. 더 보기에서 업데이트를 확인하세요.') });
      if (state === 'error') shellReceive({ type: 'toast', message: p.message });
      return;
    }
    const d = updateDialog ??= createDialog(t('Folio 업데이트'), 'update');
    if (!d.dialog.open) {
      d.dialog.classList.add('host-update');
      d.dialog.addEventListener('close', () => { updateDialog = undefined; updatesHidden = true; }, {once: true});
      d.dialog.showModal();
    }
    if (d.dialog.dataset.state !== state) {
      d.dialog.dataset.state = state;
      d.dialog.querySelector('.dialog-actions')!.replaceChildren();
      const title = {
        checking: '최신 버전 확인 중…', current: '최신 버전을 사용 중입니다.', available: '새 버전이 있습니다.',
        downloading: '설치 파일 다운로드 중…', ready: '설치 파일 검증 완료', error: '업데이트 실패',
      }[String(state)] ?? 'Folio 업데이트';
      d.body.innerHTML = uiHtml(`<section class="update-summary">
        ${actionIcon('refresh')}<div><strong role="status"></strong><div class="host-muted"></div></div>
        </section><progress aria-label="업데이트 진행률"></progress><p></p>`);
      d.body.querySelector('strong')!.textContent = t(title);
      d.body.querySelector('.host-muted')!.textContent = 'Folio ' + current +
        (latest ? ' → ' + latest + '   ·   ' + (p.size / 1048576).toFixed(2) + ' MiB' : '');
      d.body.querySelector('progress')!.hidden = state !== 'checking' && state !== 'downloading';
      const note = d.body.querySelector('p')!;
      if (state === 'available') note.textContent = t(installed
        ? '다운로드 후 설치 파일을 검증합니다. 설치 전까지 계속 편집할 수 있습니다.'
        : '포터블 버전은 ZIP을 새 폴더에 압축 해제하세요. 구형 EXE 설치본은 설치 전환 안내를 확인하세요.');
      if (state === 'ready') note.textContent = t(trusted
        ? '문서를 저장하고 Folio를 종료한 후 업데이트를 설치하고 다시 시작합니다.'
        : '게시자를 자동으로 확인할 수 없습니다. 문서를 저장하고 종료한 후 탐색기에서 선택된 MSI를 직접 실행하세요.');
      if (state === 'error') note.textContent = p.message;
      if (state === 'current') note.textContent = t('GitHub 정식 릴리스 기준입니다.');
      if (latest && state !== 'downloading') {
        const link = document.createElement('button');
        link.textContent = t('릴리스 노트 보기'); link.className = 'update-notes';
        link.onclick = () => command('releaseNotes'); d.body.append(link);
        if (!installed) {
          const guide = document.createElement('button');
          guide.textContent = t('설치 전환 안내'); guide.className = 'update-notes';
          guide.onclick = () => command('installationGuide'); d.body.append(guide);
        }
      }
      const dismiss = d.button(t(state === 'available' || state === 'ready' ? '나중에' : '닫기'), () => d.dialog.close());
      if (state === 'available') d.button(t(installed ? '설치 파일 다운로드' : '포터블 ZIP 받기'),
        () => command(installed ? 'downloadUpdate' : 'portableUpdate'), true);
      if (state === 'ready') d.button(t(trusted ? '업데이트 후 재시작' : '종료 후 파일 보기'),
        () => { d.dialog.close(); command('installUpdate'); }, true);
      if (state === 'error') d.button(t('다시 시도'), () => command('checkUpdates'), true);
      dismiss.focus();
    }
    if (state === 'downloading') {
      const bar = d.body.querySelector('progress')!;
      bar.max = p.size; bar.value = p.received;
      d.body.querySelector('p')!.textContent = bar.position === 1 ? t('설치 파일 검증 중…') : Math.floor(bar.position * 100) + '%';
    }
  }
  let updateDialog: ReturnType<typeof createDialog> | undefined;
  function settings() {
    if (modal) return;
    const original = {
      UiFontSize: preferences.UiFontSize ?? 13, BodyFontSize: preferences.BodyFontSize ?? defaultBodyFontSize, WorkspaceZoom: zoom,
      EmbedImages: preferences.EmbedImages ?? true, BodyLineHeight: preferences.BodyLineHeight ?? 1.95,
      OutlineLineHeight: preferences.OutlineLineHeight ?? 2, DocumentAlignment: preferences.DocumentAlignment ?? 'center',
      FontFamily: preferences.FontFamily ?? defaultFontFamily, Language: preferences.Language ?? 'ko',
      CheckUpdates: preferences.CheckUpdates ?? true,
    };
    const d = createDialog(t('설정'));
    d.dialog.classList.add('host-settings');
    d.body.innerHTML = uiHtml(`<p class="host-muted">변경 사항을 즉시 미리 봅니다. 저장하면 다음 실행에도 유지됩니다.</p><label>본문 · 표 줄 높이<input id="host-body-spacing" type="number" min="1" max="3" step="0.05"></label><label>문서 영역 배치<select id="host-alignment"><option value="left">왼쪽</option><option value="center">가운데</option></select></label><label>목차 줄 높이<input id="host-outline-spacing" type="number" min="1" max="3" step="0.05"></label><p class="host-muted">줄 높이 1.00–3.00배 · 0.05배 단위</p><label class="host-check"><input id="host-embed-images" type="checkbox">이미지 포함 Markdown</label><p class="host-muted">켜면 로컬 이미지를 문서에 포함하고, 끄면 이미지 파일을 별도로 저장합니다.</p><label>언어 · Language<select id="host-language"><option value="ko">한국어</option><option value="en">English</option></select></label><p class="host-muted">언어는 저장 후 다음 실행부터 적용됩니다.</p>`);
    const body = el<HTMLInputElement>('host-body-spacing'), outline = el<HTMLInputElement>('host-outline-spacing'), alignment = el<HTMLSelectElement>('host-alignment'), locale = el<HTMLSelectElement>('host-language');
    const fontField = document.createElement('div');
    fontField.innerHTML = uiHtml(`<label>한글 글꼴<input id="host-font-family" list="host-font-options" maxlength="128" required autocomplete="off"></label><datalist id="host-font-options"></datalist><p class="host-muted">설치된 글꼴 이름을 선택하거나 입력하세요. 본문·표·목차와 원문의 한글에 적용되며, 미설치 글꼴은 기본 글꼴로 표시됩니다.</p><p id="host-font-preview" class="host-font-preview">가나다라마바사 · 한글 문서 123</p>`);
    const sizes = document.createElement('div');
    sizes.className = 'host-size-controls';
    function sizeChoice(id: string, label: string, min: number, max: number, step: number, value: number) {
      const field = document.createElement('label');
      const select = document.createElement('select');
      select.id = id;
      for (let n = min; n <= max; n += step) select.add(new Option(n + (step === 1 ? ' px' : '%'), String(n)));
      select.value = String(value);
      field.append(t(label), select);
      sizes.append(field);
      return select;
    }
    const uiSize = sizeChoice('host-ui-size', 'UI 글꼴 크기', 12, 16, 1, original.UiFontSize);
    const bodySize = sizeChoice('host-body-size', '본문 글꼴 크기', 13, 22, 1, original.BodyFontSize);
    const scale = sizeChoice('host-zoom', '전체 화면 배율', 80, 150, 10, original.WorkspaceZoom);
    const hint = document.createElement('p');
    hint.className = 'host-muted';
    hint.textContent = t('Ctrl + 휠로 확대·축소하고 Ctrl + 0으로 100%로 복원합니다.');
    d.body.firstElementChild!.after(sizes, hint, fontField);
    const font = el<HTMLInputElement>('host-font-family'); font.value = original.FontFamily;
    fontFamilies.forEach(family => { const option = document.createElement('option'); option.value = family; el('host-font-options').append(option); });
    body.value = String(original.BodyLineHeight); outline.value = String(original.OutlineLineHeight); alignment.value = original.DocumentAlignment; locale.value = original.Language;
    const embed = el<HTMLInputElement>('host-embed-images'); embed.checked = original.EmbedImages;
    d.body.insertAdjacentHTML('beforeend', uiHtml(`<label class="host-check"><input type="checkbox" id="host-check-updates">시작할 때 자동으로 업데이트 확인</label><p class="host-muted">하루 한 번 GitHub에 새 버전을 확인합니다. 다운로드와 설치는 직접 선택합니다.</p>`));
    const updates = el<HTMLInputElement>('host-check-updates'); updates.checked = original.CheckUpdates;
    let saved = false;
    const values = () => ({
      UiFontSize: Number(uiSize.value), BodyFontSize: Number(bodySize.value), WorkspaceZoom: Number(scale.value),
      EmbedImages: embed.checked, BodyLineHeight: body.valueAsNumber, OutlineLineHeight: outline.valueAsNumber,
      DocumentAlignment: alignment.value, FontFamily: font.value.trim(), Language: locale.value,
      CheckUpdates: updates.checked,
    });
    const preview = () => { font.setCustomValidity(validFontFamily(font.value) ? '' : t('유효한 글꼴 이름을 입력하세요.')); save.disabled = !font.validity.valid || !body.validity.valid || !outline.validity.valid || !Number.isFinite(body.valueAsNumber + outline.valueAsNumber); if (!save.disabled) send({ type: 'hostPreferences', preferences: values(), save: false }); };
    d.button(t('기본값'), () => {
      uiSize.value = '13'; bodySize.value = String(defaultBodyFontSize); scale.value = '100';
      embed.checked = updates.checked = true; body.value = '1.95'; outline.value = '2';
      alignment.value = 'center'; font.value = defaultFontFamily; preview();
    });
    d.button(t('취소'), () => d.dialog.close()); const save = d.button(t('저장'), () => { saved = true; send({ type: 'hostPreferences', preferences: values(), save: true }); d.dialog.close(); }, true);
    [uiSize, bodySize, scale, body, outline, alignment, font].forEach(input => input.addEventListener('input', preview));
    d.dialog.addEventListener('close', () => { if (!saved) send({ type: 'hostPreferences', preferences: original, save: false }); }); d.dialog.showModal();
  }
  function examples() {
    if (modal) return;
    const d = createDialog(t('기본 예제'));
    for (const [id, label] of [['formatting', t('표·제목 편집')], ['layout', t('표·이미지 크기 조절')], ['mermaid', t('Mermaid 다이어그램')]]) {
      const b = document.createElement('button'); b.className = 'host-example'; b.textContent = label;
      b.onclick = () => { d.dialog.close(); command('openExample', { path: id }); }; d.body.append(b);
    }
    d.button(t('닫기'), () => d.dialog.close()); d.dialog.showModal();
  }
  function showPath() {
    if (modal) return; const d = createDialog(t('파일 전체 경로')); const input = document.createElement('textarea'); input.readOnly = true; input.setAttribute('aria-label', t('파일 전체 경로')); input.value = path || t('저장한 문서의 경로가 여기에 표시됩니다.'); d.body.append(input);
    d.button(t('닫기'), () => d.dialog.close()); const copy = d.button(t('전체 경로 복사'), () => { command('copyPath'); d.dialog.close(); }, true); copy.disabled = !path; d.dialog.showModal(); input.focus(); input.select();
  }
  function rename(h: Heading) {
    if (modal) return; const d = createDialog(t('제목 이름 변경')); const input = document.createElement('input'); input.value = h.label; input.setAttribute('aria-label', t('제목 이름')); d.body.append(input);
    const apply = () => { if (input.value.trim()) { shellReceive({ type: 'renameHeading', id: h.id, title: input.value.trim() }); d.dialog.close(); } };
    d.button(t('취소'), () => d.dialog.close()); d.button(t('변경'), apply, true); input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply(); } }; d.dialog.showModal(); input.select();
  }
  function renderTree() {
    const filter = el<HTMLInputElement>('host-filter').value.trim().toLocaleLowerCase(); const key = JSON.stringify([headings, filter, [...collapsed]]);
    if (key === treeKey) return; treeKey = key;
    const tree = el('host-outline'), oldFocus = (document.activeElement as HTMLElement)?.dataset.heading; tree.replaceChildren();
    const byId = new Map(headings.map(h => [h.id, h])); const visible = new Set<string>();
    headings.filter(h => h.label.toLocaleLowerCase().includes(filter)).forEach(h => { let p: Heading | undefined = h; while (p) { visible.add(p.id); p = byId.get(p.parentId ?? ''); } });
    const items: HTMLElement[] = [];
    headings.filter(h => visible.has(h.id)).forEach(h => {
      let parent = byId.get(h.parentId ?? ''), depth = 0; while (parent) { if (!filter && collapsed.has(parent.id)) return; depth++; parent = byId.get(parent.parentId ?? ''); }
      const row = document.createElement('div'); row.className = 'host-tree-row'; row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(depth + 1)); row.tabIndex = h.id === active || !items.length ? 0 : -1; row.dataset.heading = h.id; row.style.paddingLeft = `${8 + depth * 15}px`; row.setAttribute('aria-selected', String(h.id === active)); row.title = `H${h.depth} · ${h.label}`;
      const children = headings.some(x => x.parentId === h.id); const caret = document.createElement('span'); caret.className = 'host-caret'; caret.setAttribute('aria-hidden', 'true');
      if (children) caret.innerHTML = actionIcon('next');
      if (children) { row.setAttribute('aria-expanded', String(!collapsed.has(h.id) || !!filter)); caret.onclick = e => { e.stopPropagation(); if (collapsed.has(h.id)) collapsed.delete(h.id); else collapsed.add(h.id); renderTree(); }; }
      const text = document.createElement('span'); text.textContent = h.label || t('(빈 제목)'); row.append(caret, text); row.onclick = () => shellReceive({ type: 'jump', id: h.id }); row.oncontextmenu = e => { e.preventDefault(); rename(h); };
      row.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); } else if (e.key === 'F2' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); rename(h); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[items.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); } else if (children && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); if (e.key === 'ArrowLeft') collapsed.add(h.id); else collapsed.delete(h.id); renderTree(); } };
      items.push(row); tree.append(row);
    });
    el('host-count').textContent = String(headings.length).padStart(2, '0'); el('host-empty').hidden = items.length > 0; el('host-empty').textContent = filter ? t('일치하는 제목이 없습니다.') : t('제목을 쓰면 목차가 나타납니다.\n# 제목으로 시작해보세요.');
    if (oldFocus) items.find(row => row.dataset.heading === oldFocus)?.focus();
  }
  function action(name: string) {
    closeMenu(true);
    if (name === 'recent') recent();
    else if (name === 'exportPlain') void exportPlain();
    else if (name === 'theme') chooseTheme();
    else if (name === 'configuration') settings();
    else if (name === 'checkUpdates') { updatesHidden = false; command(name); }
    else if (name === 'examples') examples();
    else if (name === 'sidebar') setSidebar(shell.classList.contains('host-no-sidebar'));
    else if (name === 'focus') toggleFocus();
    else if (name === 'path') showPath();
    else command(name);
  }
  shell.querySelectorAll<HTMLElement>('[data-host-command]').forEach(b => b.onclick = () => action(b.dataset.hostCommand!));
  el('host-path').onclick = showPath;
  el('host-path').oncontextmenu = e => { e.preventDefault(); if (path) command('copyPath'); };
  for (const [triggerId, menuId] of menus) {
    el(triggerId).onclick = () => { if (el(menuId).hidden) openMenu(triggerId, menuId); else closeMenu(true); };
    el(triggerId).onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(triggerId, menuId, e.key === 'ArrowUp'); } };
  }
  el('host-filter').oninput = renderTree;
  const menuSelector = '.host-popup,#host-more,#host-new,#host-open-options';
  document.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest(menuSelector)) closeMenu(); });
  document.addEventListener('focusin', e => { if (!(e.target as HTMLElement).closest(menuSelector)) closeMenu(); });
  document.addEventListener('keydown', e => {
    const target = e.target as HTMLElement;
    const menu = target.closest<HTMLElement>('.host-popup');
    if (menu) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
      if (e.key === 'Tab') { closeMenu(true); return; }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault(); const buttons = menuItems(menu); const index = buttons.indexOf(target as HTMLButtonElement);
        buttons[e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length].focus();
      }
    }
    if (e.isComposing || modal) return;
    if (e.ctrlKey && !target.closest('#app') && (e.key.toLowerCase() === 'f' || (e.shiftKey && e.key.toLowerCase() === 'm'))) { e.preventDefault(); e.stopImmediatePropagation(); command(e.key.toLowerCase() === 'f' ? 'find' : 'toggleMode'); }
    if (e.ctrlKey && ['s', 'o', 'n'].includes(e.key.toLowerCase()) && !target.closest('#app')) { e.preventDefault(); e.stopImmediatePropagation(); const key = e.key.toLowerCase(); action(key === 's' ? e.shiftKey ? 'saveAs' : 'save' : key === 'o' ? e.shiftKey ? 'recent' : 'open' : 'new'); }
  }, true);
  const grip = el('host-grip'); let drag: { x: number; width: number } | undefined;
  const width = (value: number, save: boolean) => { const n = Math.max(200, Math.min(420, value)); shell.style.setProperty('--sidebar-width', `${n}px`); grip.setAttribute('aria-valuenow', String(n)); if (save) send({ type: 'hostPreferences', preferences: { SidebarWidth: n }, save: true }); };
  grip.onpointerdown = e => { drag = { x: e.clientX, width: el('host-outline').closest('aside')!.getBoundingClientRect().width }; grip.setPointerCapture(e.pointerId); };
  grip.onpointermove = e => { if (drag) width(drag.width + e.clientX - drag.x, false); };
  grip.onpointerup = e => { if (drag) width(drag.width + e.clientX - drag.x, true); drag = undefined; };
  grip.onpointercancel = () => { if (drag) width(drag.width, false); drag = undefined; };
  grip.onkeydown = e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); width(Number(grip.getAttribute('aria-valuenow')) + (e.key === 'ArrowLeft' ? -10 : 10), true); } };
  bridge.addEventListener('message', event => {
    const p = event.data;
    if (p.type === 'hostState' && p.documentId && p.documentId !== currentId) { closeMenu(); showTools(false); currentId = p.documentId; }
    if (p.type === 'folderRoot') setSidebar(true);
    if (p.type === 'hostState') {
      path = p.path ?? '';
      if (!el('host-menu').hidden) updateMore();
      preferences = p.preferences; headings = p.headings ?? [];
      const uiSize = preferences.UiFontSize ?? 13;
      const bodySize = preferences.BodyFontSize ?? defaultBodyFontSize;
      zoom = preferences.WorkspaceZoom ?? 100;
      root.style.setProperty('--ui-size', uiSize + 'px');
      root.style.setProperty('--body-size', bodySize + 'px');
      if (zoomReset.textContent !== zoom + '%') zoomReset.textContent = zoom + '%';
      el('host-path').hidden = !!p.tabs?.length;
      el('host-path').querySelector('span')!.textContent = `${p.dirty ? '● ' : ''}${p.name}`;
      el('host-path').title = path || p.name;
      el('host-status').textContent = p.dirty ? t('● 저장하지 않은 변경') : t('✓ 모든 변경 저장됨');
      if (!drag) width(preferences.SidebarWidth ?? 260, false);
      shell.style.setProperty('--outline-height', `${uiSize * (preferences.OutlineLineHeight ?? 2) + 6}px`);
      renderTree();
    }
    else if (p.type === 'hostCursor') { active = p.headingId ?? ''; shell.querySelectorAll<HTMLElement>('[data-heading]').forEach(row => { const selected = row.dataset.heading === active; row.setAttribute('aria-selected', String(selected)); row.tabIndex = selected ? 0 : -1; }); }
    else if (p.type === 'hostAction') action(p.name);
    else if (p.type === 'hostUpdate') showUpdate(p);
    else if (p.type === 'hostDialog') { dialogs.push(p); if (modal && localDialog !== 'host') modal.close(); showNext(); }
    workspace.receive(p);
  });
  return workspace.saveFolder;
}
