import { runScopeHandlers, type EditorView, type Panel } from '@codemirror/view';
import {
  closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel,
  replaceAll, replaceNext, SearchQuery, selectMatches, setSearchQuery,
} from '@codemirror/search';
import { t, tr, uiHtml } from './i18n';
import { actionIcon } from './workspace-icons';
import './source-search.css';

const panels = new WeakMap<EditorView, (replace: boolean) => void>();

export function openSourceSearch(view: EditorView, replace: boolean) {
  const show = panels.get(view);
  // Reopening from a field must keep the query, including regex syntax and replacement.
  if (!show || view.hasFocus) openSearchPanel(view);
  panels.get(view)?.(replace);
}

export function createSourceSearch(view: EditorView): Panel {
  const dom = document.createElement('div');
  dom.className = 'cm-search';
  dom.setAttribute('role', 'search');
  dom.setAttribute('aria-label', t('본문 찾기'));
  dom.innerHTML = uiHtml(`
    <div class="find-row">
      <button name="expand" aria-expanded="false" title="바꾸기 (Ctrl+H)" aria-label="바꾸기">${actionIcon('next')}<span>바꾸기</span></button>
      <input name="search" main-field placeholder="찾기" aria-label="검색어" autocomplete="off" spellcheck="false">
      <div class="find-flags">
        <button name="case" title="대소문자 구분" aria-label="대소문자 구분" aria-pressed="false">Aa</button>
        <button name="word" title="단어 단위로 찾기" aria-label="단어 단위로 찾기" aria-pressed="false"><u>ab</u></button>
        <button name="re" title="정규식" aria-label="정규식" aria-pressed="false">.*</button>
      </div>
      <output aria-live="polite"></output>
      <button name="prev" title="이전 일치 (Shift+Enter / Shift+F3)" aria-label="이전 일치">${actionIcon('matchUp')}</button>
      <button name="next" title="다음 일치 (Enter / F3)" aria-label="다음 일치">${actionIcon('matchDown')}</button>
      <button name="select" title="일치 항목 모두 선택" aria-label="일치 항목 모두 선택">${actionIcon('selectMatches')}</button>
      <button name="more" aria-label="검색 옵션" title="검색 옵션" aria-expanded="false">${actionIcon('more')}</button>
      <button name="dismiss" title="찾기 닫기 (Esc)" aria-label="찾기 닫기">${actionIcon('close')}</button>
    </div>
    <div class="replace-row" hidden>
      <input name="replace" aria-label="바꿀 내용" placeholder="바꿀 내용" autocomplete="off" spellcheck="false">
      <button name="replaceNext">바꾸기</button>
      <button name="replaceAll">모두 바꾸기</button>
    </div>`);
  const button = (name: string) => dom.querySelector<HTMLButtonElement>(`button[name=${name}]`)!;
  const [field, replacement] = dom.querySelectorAll('input');
  const row = dom.querySelector<HTMLElement>('.replace-row')!;
  const count = dom.querySelector('output')!;
  const expand = button('expand'), more = button('more'), select = button('select');
  const prev = button('prev'), next = button('next'), one = button('replaceNext'), all = button('replaceAll');
  const flags = [button('case'), button('word'), button('re')];
  let query = getSearchQuery(view.state);
  let starts: number[] = [], total = 0, timer: ReturnType<typeof setTimeout>;

  function show(replace: boolean) {
    row.hidden = !replace || view.state.readOnly;
    expand.ariaExpanded = String(!row.hidden);
    more.ariaExpanded = 'false';
    const target = row.hidden || !field.value ? field : replacement;
    target.focus(); target.select();
  }

  function syncFields() {
    if (field.value !== query.search) field.value = query.search;
    if (replacement.value !== query.replace) replacement.value = query.replace;
    const values = [query.caseSensitive, query.wholeWord, query.regexp];
    flags.forEach((flag, i) => flag.ariaPressed = String(values[i]));
  }

  function display(index: number) {
    const invalid = !!query.search && !query.valid;
    count.textContent = invalid ? '.* !' : `${index} / ${total}`;
    count.title = invalid ? t('잘못된 정규식') : !query.search ? t('검색어를 입력하세요')
      : !total ? t('일치하는 결과 없음') : tr`전체 ${total}개 중 ${index}번째 일치`;
    count.setAttribute('aria-label', count.title);
    field.setAttribute('aria-invalid', String(invalid));
    count.classList.toggle('empty', !!query.search && !total);
    prev.disabled = next.disabled = one.disabled = all.disabled = !total;
    // CodeMirror's selectMatches command refuses more than 1,000 ranges.
    select.disabled = !total || total > 1000;
    select.title = t(total > 1000 ? '최대 1,000개까지 선택할 수 있습니다' : '일치 항목 모두 선택');
  }

  function recount() {
    const state = view.state, from = state.selection.main.from;
    starts = []; total = 0;
    let index = 0;
    if (query.valid) {
      const cursor = query.getCursor(state);
      while (true) {
        const hit = cursor.next();
        if (hit.done) break;
        if (total < 10000) starts.push(hit.value.from);
        total++;
        if (hit.value.from === from) index = total;
      }
    }
    display(index);
  }

  function refresh() {
    clearTimeout(timer);
    if (query.valid && view.state.doc.length > 100000) {
      count.textContent = '…';
      starts = []; total = 0;
      prev.disabled = next.disabled = one.disabled = all.disabled = select.disabled = false;
      timer = setTimeout(recount, 120);
    } else recount();
  }

  function commit(searchChanged: boolean) {
    const [caseSensitive, wholeWord, regexp] = flags.map(flag => flag.ariaPressed === 'true');
    const spec = new SearchQuery({ search: field.value, replace: replacement.value, caseSensitive, wholeWord, regexp });
    if (spec.eq(query)) return;
    const hit = searchChanged && spec.valid ? spec.getCursor(view.state).next() : undefined;
    view.dispatch({
      effects: setSearchQuery.of(spec),
      ...(hit && !hit.done ? { selection: { anchor: hit.value.from, head: hit.value.to }, scrollIntoView: true } : {}),
    });
  }
  field.oninput = event => { if (!(event as InputEvent).isComposing) commit(true); };
  field.addEventListener('compositionend', () => commit(true));
  replacement.oninput = () => commit(false);
  for (const flag of flags) flag.onclick = () => {
    flag.ariaPressed = String(flag.ariaPressed !== 'true'); commit(true);
  };
  expand.hidden = view.state.readOnly;
  expand.onclick = () => show(row.hidden);
  more.onclick = () => { more.ariaExpanded = String(more.ariaExpanded !== 'true'); };
  prev.onclick = () => findPrevious(view);
  next.onclick = () => findNext(view);
  select.onclick = () => { if (selectMatches(view)) view.focus(); };
  one.onclick = () => { replaceNext(view); replacement.focus(); };
  all.onclick = () => { replaceAll(view); replacement.focus(); };
  button('dismiss').onclick = () => closeSearchPanel(view);
  dom.onkeydown = event => {
    if (event.isComposing) return;
    if (runScopeHandlers(view, event, 'search-panel')) event.preventDefault();
    else if (event.key === 'Enter' && (event.target === field || event.target === replacement)) {
      event.preventDefault();
      if (query.valid) (event.target === replacement ? replaceNext : event.shiftKey ? findPrevious : findNext)(view);
    }
  };

  syncFields();
  return {
    dom,
    mount() { panels.set(view, show); show(false); refresh(); },
    update(update) {
      const current = getSearchQuery(update.state);
      const changed = current.search !== query.search || current.caseSensitive !== query.caseSensitive ||
        current.wholeWord !== query.wholeWord || current.regexp !== query.regexp;
      if (!query.eq(current)) { query = current; syncFields(); }
      if (changed || update.docChanged) refresh();
      else if (update.selectionSet && total) {
        const from = update.state.selection.main.from;
        if (total > starts.length && from > starts[starts.length - 1]) refresh();
        else display(starts.indexOf(from) + 1);
      }
    },
    destroy() { panels.delete(view); clearTimeout(timer); },
  };
}
