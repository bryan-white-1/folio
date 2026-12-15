import { t, tr, uiHtml } from './i18n';
import { actionIcon } from './workspace-icons';
import type { EditorState } from '@milkdown/kit/prose/state';
import type { HeadingStatus } from './heading-commands';
import { normalizeColor, type ColorStatus } from './text-color-markdown';
import { tableContext, tableActionReason, validTableSize, type TableAction } from './table-commands';
import './format-toolbar.css';

export interface FormatActions<T> {
  prepare(): Promise<void>;
  capture(): T;
  status(): { heading: HeadingStatus; color: ColorStatus; table: EditorState | null; canInsert: boolean };
  focus(): void;
  heading(level: number, target: T): Promise<void>;
  color(value: string | null, target: T): Promise<void>;
  exportWithoutColor(): Promise<void>;
  table(action: TableAction, target: T): Promise<void>;
  copy(target: T): Promise<void>;
  insert(rows: number, cols: number, target: T): Promise<void>;
  tableCellElement(): HTMLElement | null;
}
const labels: Record<TableAction, string> = {
  'row-before': t('위에 행 추가'), 'row-after': t('아래에 행 추가'), 'row-delete': t('행 삭제'),
  'col-before': t('왼쪽에 열 추가'), 'col-after': t('오른쪽에 열 추가'), 'col-delete': t('열 삭제'),
  'select-row': t('행 선택'), 'select-col': t('열 선택'), 'select-table': t('표 전체 선택'),
  clear: t('내용 지우기'), delete: t('표 삭제'), left: t('왼쪽 정렬'), center: t('가운데 정렬'), right: t('오른쪽 정렬'),
};

export class FormatToolbar<T> {
  private headingButton = document.getElementById('heading-picker') as HTMLButtonElement;
  private colorButton = document.getElementById('color-picker') as HTMLButtonElement;
  private insertButton = document.querySelector<HTMLButtonElement>('[data-command="table"]')!;
  private options = document.getElementById('insert-options') as HTMLButtonElement;
  private panel = document.createElement('div');
  private target: T | null = null;
  private anchor: HTMLElement | null = null;
  private positionPoint: { x: number; y: number } | null = null;
  private pendingOpen = 0;
  private frame = 0;
  constructor(private actions: FormatActions<T>) {
    this.panel.className = 'format-popover'; this.panel.hidden = true;
    this.panel.id = 'format-popover'; this.panel.tabIndex = -1;
    document.body.append(this.panel);
    this.headingButton.setAttribute('aria-controls', this.panel.id);
    this.colorButton.setAttribute('aria-controls', this.panel.id);
    this.colorButton.onmousedown = e => e.preventDefault();
    this.colorButton.onclick = () => void this.open('color', this.colorButton);
    for (const button of [this.insertButton, this.options]) {
      button.setAttribute('aria-controls', this.panel.id);
      button.setAttribute('aria-expanded', 'false');
      button.onmousedown = e => e.preventDefault();
    }
    this.options.onclick = () => void this.open('tools', this.options);
    this.options.onkeydown = e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); void this.open('tools', this.options); }
    };
    this.headingButton.onmousedown = e => e.preventDefault();
    this.headingButton.onclick = () => void this.open('heading', this.headingButton);
    this.insertButton.onclick = () => void this.open(this.actions.status().table ? 'context' : 'insert', this.insertButton);
    this.panel.addEventListener('keydown', e => this.menuKeys(e));
    document.addEventListener('pointerdown', e => {
      if (!this.panel.hidden && !this.panel.contains(e.target as Node) && !this.anchor?.contains(e.target as Node)) this.close(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !this.panel.hidden) { e.preventDefault(); e.stopPropagation(); this.close(true); }
    }, true);
    document.getElementById('editor-scroll')!.addEventListener('scroll', () => this.schedulePosition());
    window.addEventListener('resize', () => this.schedulePosition());
    new ResizeObserver(() => this.schedulePosition()).observe(document.getElementById('editor-scroll')!);
  }
  close(focus = false) {
    this.pendingOpen++;
    this.panel.hidden = true; this.target = null;
    if (this.anchor instanceof HTMLButtonElement) this.anchor.setAttribute('aria-expanded', 'false');
    this.anchor = null; this.positionPoint = null;
    if (focus) this.actions.focus();
  }
  update() {
    const { heading, color, canInsert, table } = this.actions.status();
    this.colorButton.style.setProperty('--text-color', color.mixed ? 'var(--muted)' : color.color ?? 'currentColor');
    this.colorButton.dataset.mixed = String(color.mixed);
    this.colorButton.title = t('글자색') + ' · ' + (color.mixed ? t('혼합') : color.color ?? t('기본색'));
    this.headingButton.disabled = !heading.enabled;
    this.headingButton.title = heading.reason || t('본문·제목 선택 (제목 Ctrl+1–6 · 본문 Ctrl+Alt+0 · 기존 Ctrl+Alt+1–6 지원)');
    this.headingButton.querySelector('span')!.textContent = !heading.enabled ? t('서식') : heading.level === null ? t('혼합') : heading.level ? tr`제목 ${heading.level}` : t('본문');
    this.insertButton.disabled = !table && !canInsert;
    this.insertButton.title = table ? t('표 편집 (Shift+F10)') : canInsert ? t('표 삽입 · 행과 열 선택') : t('표 밖의 문단에서 표를 삽입하세요');
    const popup = table ? 'menu' : 'dialog';
    if (this.insertButton.getAttribute('aria-haspopup') !== popup) {
      this.insertButton.setAttribute('aria-haspopup', popup);
      this.insertButton.setAttribute('aria-label', table ? t('표 편집') : t('표 삽입'));
      if (document.documentElement.dataset.nativeShell) this.insertButton.innerHTML = table ? `${actionIcon('table')}${actionIcon('down')}` : actionIcon('table');
      else this.insertButton.textContent = table ? t('표 편집') + ' ⌄' : '▦';
    }
    this.schedulePosition();
  }
  private schedulePosition() {
    if (this.panel.hidden || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.position(); });
  }
  private position() {
    if (this.panel.hidden || !this.anchor) return;
    if (this.anchor instanceof HTMLButtonElement && !this.anchor.getClientRects().length) {
      this.close(true); return;
    }
    const a = this.anchor.getBoundingClientRect();
    const x = this.positionPoint?.x ?? a.left;
    const y = this.positionPoint?.y ?? a.bottom + 7;
    const h = this.panel.offsetHeight;
    // CSS keeps the panel in bounds even before the resize animation frame runs.
    this.panel.style.left = `clamp(8px, ${x}px, calc(100vw - ${this.panel.offsetWidth + 8}px))`;
    this.panel.style.top = `clamp(8px, ${y}px, calc(100vh - ${h + 8}px))`;
  }
  async open(kind: 'heading' | 'insert' | 'context' | 'color' | 'tools', anchor?: HTMLElement, point?: { x: number; y: number }) {
    if (anchor && anchor === this.anchor) { this.close(true); return; }
    const token = ++this.pendingOpen;
    await this.actions.prepare();
    if (token !== this.pendingOpen) return;
    const status = this.actions.status();
    if ((kind === 'heading' && !status.heading.enabled) || (kind === 'insert' && !status.canInsert) || (kind === 'context' && !status.table)) return;
    anchor ??= this.actions.tableCellElement() ?? undefined;
    if (!anchor) return;
    if (this.anchor instanceof HTMLButtonElement) this.anchor.setAttribute('aria-expanded', 'false');
    this.anchor = anchor;
    if (anchor instanceof HTMLButtonElement) anchor.setAttribute('aria-expanded', 'true');
    this.positionPoint = point ?? null; this.target = this.actions.capture();
    this.panel.replaceChildren(); this.panel.hidden = false;
    this.panel.setAttribute('role', kind === 'insert' || kind === 'color' ? 'dialog' : 'menu');
    this.panel.setAttribute('aria-label', kind === 'color' ? t('글자색') : kind === 'heading' ? t('본문·제목 선택') : kind === 'insert' ? t('표 크기 선택') : kind === 'tools' ? t('삽입 메뉴') : t('표 편집 메뉴'));
    this.panel.classList.toggle('tools-popover', kind === 'tools');
    this.panel.classList.toggle('insert-popover', kind === 'insert');
    this.panel.classList.toggle('color-popover', kind === 'color');
    if (kind === 'tools') {
      for (const button of document.querySelectorAll<HTMLButtonElement>('.format-tools [data-command]')) {
        if (button.getClientRects().length || (button === this.insertButton && status.table)) continue;
        const option = this.item(button.getAttribute('aria-label')!, () => {
          this.close(true);
          if (button === this.insertButton) void this.open('insert', this.options);
          else button.click();
        });
        option.disabled = button.disabled;
        option.title = button.title;
      }
    } else if (kind === 'color') this.colorForm(status.color);
    else if (kind === 'heading') {
      for (let level = 0; level <= 6; level++) {
        const b = this.item(level ? tr`제목 ${level}` : t('본문'), () => {
          const target = this.target; this.close(); if (target) void this.actions.heading(level, target);
        });
        b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(status.heading.level === level));
        b.dataset.level = String(level);
        b.innerHTML = `<span class="heading-tag">${level ? 'H' + level : '¶'}</span><span class="heading-sample">${level ? t('제목 ') + level : t('본문')}</span><kbd>${level ? 'Ctrl+' + level : 'Ctrl+Alt+0'}</kbd><span class="menu-check">${status.heading.level === level ? '✓' : ''}</span>`;
      }
    } else if (kind === 'insert') this.insertionForm();
    else {
      const copy = this.item(t('복사'), () => {
        const target = this.target; this.close(); if (target) void this.actions.copy(target);
      });
      copy.dataset.action = 'copy'; copy.title = t('선택한 셀 복사 (Ctrl+C)');
      copy.innerHTML = uiHtml('<span>복사</span><kbd>Ctrl+C</kbd>');
      this.panel.append(Object.assign(document.createElement('hr'), { className: 'menu-divider' }));
      const groups: TableAction[][] = [['row-before', 'row-after', 'col-before', 'col-after'], ['left', 'center', 'right'], ['select-row', 'select-col', 'select-table', 'clear'], ['row-delete', 'col-delete', 'delete']];
      const alignment = status.table && tableContext(status.table)?.alignment;
      groups.forEach((group, index) => {
        if (index) this.panel.append(Object.assign(document.createElement('hr'), { className: 'menu-divider' }));
        group.forEach(action => {
          const b = this.item(labels[action], () => void this.execute(action));
          b.dataset.action = action;
          const reason = status.table ? tableActionReason(status.table, action) : t('표 셀을 선택하세요');
          b.disabled = !!reason; b.title = reason || labels[action];
          if (['left', 'center', 'right'].includes(action)) {
            b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(action === alignment));
          }
          if (action.includes('delete')) b.classList.add('danger');
        });
      });
      const hint = document.createElement('p'); hint.className = 'menu-hint'; hint.textContent = t('Tab 셀 이동 · 마지막 셀에서 행 추가 · Enter 표 밖으로'); this.panel.append(hint);
    }
    this.position();
    (this.panel.querySelector<HTMLElement>(kind === 'insert' ? 'input' : '[aria-checked="true"]') ?? this.panel.querySelector<HTMLElement>('button:not(:disabled),input') ?? this.panel).focus();
  }
  private item(label: string, click: () => void) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'format-menu-item'; b.setAttribute('role', 'menuitem'); b.textContent = label; b.onclick = click; this.panel.append(b); return b;
  }
  private colorForm(status: ColorStatus) {
    const title = document.createElement('div'); title.className = 'popover-title'; title.textContent = t('글자색'); this.panel.append(title);
    const hint = document.createElement('p'); hint.className = 'menu-hint';
    hint.textContent = !status.enabled ? t('색상을 적용할 텍스트를 선택하세요. 코드 구간은 제외됩니다.') : status.mixed ? t('혼합 색상 · 선택 영역에 적용') : t('선택 영역에 적용');
    this.panel.append(hint);
    const apply = (color: string | null) => { const target = this.target; this.close(); if (target) void this.actions.color(color, target); };
    const reset = this.item(t('기본색 복원'), () => apply(null)); reset.removeAttribute('role'); reset.dataset.color = 'reset'; reset.disabled = !status.enabled;
    const palette = document.createElement('div'); palette.className = 'color-palette'; palette.setAttribute('role', 'group'); palette.setAttribute('aria-label', t('기본 팔레트'));
    for (const color of ['#D32F2F', '#C2410C', '#A16207', '#15803D', '#0F766E', '#2563EB', '#7C3AED', '#BE185D', '#F87171', '#FB923C', '#FACC15', '#4ADE80', '#2DD4BF', '#60A5FA', '#A78BFA', '#F472B6', '#111827', '#475569', '#94A3B8', '#FFFFFF']) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.color = color;
      button.style.setProperty('--swatch', color); button.setAttribute('aria-label', color); button.title = color;
      button.setAttribute('aria-pressed', String(!status.mixed && status.color === color)); button.disabled = !status.enabled;
      button.onclick = () => apply(color); palette.append(button);
    }
    this.panel.append(palette);
    const form = document.createElement('form'); form.className = 'color-form';
    form.innerHTML = uiHtml('<label>HEX 색상<input name="hex" aria-label="HEX 색상" placeholder="#D32F2F" pattern="#[0-9a-fA-F]{6}" maxlength="7" required spellcheck="false" autocomplete="off"></label><button type="submit" class="primary">적용</button>');
    const input = form.elements.namedItem('hex') as HTMLInputElement;
    input.value = status.mixed ? '' : status.color ?? '#D32F2F'; input.disabled = !status.enabled;
    form.querySelector('button')!.disabled = !status.enabled;
    form.onsubmit = event => { event.preventDefault(); const color = normalizeColor(input.value); if (color && form.reportValidity()) apply(color); };
    this.panel.append(form);
    const note = document.createElement('p'); note.className = 'menu-hint'; note.textContent = t('외부 편집기의 HTML 지원에 따라 색상이 생략될 수 있습니다.'); this.panel.append(note);
    const exportButton = this.item(t('색상 제거 Markdown 내보내기'), () => { this.close(); void this.actions.exportWithoutColor(); });
    exportButton.removeAttribute('role'); exportButton.dataset.action = 'export-no-color';
  }
  private async execute(action: TableAction) {
    await this.actions.prepare();
    const target = this.target ?? this.actions.capture();
    this.close(); await this.actions.table(action, target);
  }
  private insertionForm() {
    const title = document.createElement('div'); title.className = 'popover-title'; title.textContent = t('표 삽입'); this.panel.append(title);
    const preview = document.createElement('p'); preview.className = 'grid-preview'; this.panel.append(preview);
    const grid = document.createElement('div'); grid.className = 'table-size-grid'; grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', t('빠른 표 크기')); this.panel.append(grid);
    const form = document.createElement('form');
    form.innerHTML = uiHtml('<div class="table-size-fields"><label>행 <small>머리행 포함</small><input name="rows" aria-label="표 행 수" type="number" min="2" max="100" step="1" value="3" required></label><label>열<input name="cols" aria-label="표 열 수" type="number" min="1" max="50" step="1" value="2" required></label></div><p class="menu-hint">첫 행은 머리행입니다. 2–100행 · 1–50열</p><button class="primary insert-submit" type="submit">표 만들기</button>');
    this.panel.append(form);
    const rows = form.elements.namedItem('rows') as HTMLInputElement, cols = form.elements.namedItem('cols') as HTMLInputElement;
    const paint = (r: number, c: number) => {
      preview.textContent = tr`${r}행 × ${c}열`;
      grid.querySelectorAll<HTMLElement>('button').forEach(b => b.classList.toggle('active', Number(b.dataset.row) <= r && Number(b.dataset.col) <= c));
    };
    const apply = (r: number, c: number) => {
      if (!validTableSize(r, c)) return;
      const target = this.target; this.close(); if (target) void this.actions.insert(r, c, target);
    };
    for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.row = String(r); b.dataset.col = String(c);
      b.setAttribute('aria-label', tr`${Math.max(2, r)}행 ${c}열 표 삽입`); b.tabIndex = -1;
      b.onmouseenter = () => paint(Math.max(2, r), c); b.onclick = () => apply(Math.max(2, r), c); grid.append(b);
    }
    grid.onmouseleave = () => paint(Number(rows.value), Number(cols.value));
    form.oninput = () => paint(Number(rows.value), Number(cols.value));
    form.onsubmit = e => { e.preventDefault(); if (form.reportValidity()) apply(Number(rows.value), Number(cols.value)); };
    paint(3, 2);
  }
  private menuKeys(e: KeyboardEvent) {
    if (this.panel.classList.contains('color-popover')) {
      if (e.key === 'Tab') {
        const targets = [...this.panel.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)')];
        const index = targets.indexOf(document.activeElement as HTMLElement);
        e.preventDefault(); targets[(index + (e.shiftKey ? -1 : 1) + targets.length) % targets.length]?.focus();
      }
      return;
    }
    const insertion = this.panel.classList.contains('insert-popover');
    const buttons = Array.from(this.panel.querySelectorAll<HTMLElement>(insertion ? 'input,button[type="submit"]' : 'button:not(:disabled)'));
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Tab' && insertion) {
      e.preventDefault(); buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    } else if (e.key === 'Tab') { e.preventDefault(); this.close(true); }
    else if (!insertion && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  }
}
