import { t, uiHtml } from './i18n';
import { crop, decodeImage, draw, encodeImage, resize, transform, type Frame, type Rect } from './image-transform';
import { installCrop } from './image-crop';
import './image-editor.css';

type Target = { documentId: string; src: string; replace?: (src: string) => void };
let dismiss: (() => void) | undefined;
export function dismissImageEditor() { dismiss?.(); }

function request(documentId: string, op: 'read' | 'asset' | 'copy', fields: object, signal: AbortSignal) {
  const bridge = window.chrome?.webview;
  if (!bridge || signal.aborted) throw new Error(t('로컬 이미지 편집은 Windows 앱에서 사용할 수 있습니다.'));
  const requestId = crypto.randomUUID();
  return new Promise<string>((resolve, reject) => {
    const cancel = () => { cleanup(); reject(new Error(t('이미지 읽기 취소'))); };
    const timer = setTimeout(cancel, op === 'copy' ? 600000 : 60000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      bridge!.removeEventListener('message', receive);
    }
    function receive({ data }: MessageEvent) {
      if (data.type !== 'imageEditResult' || data.requestId !== requestId || data.documentId !== documentId) return;
      cleanup();
      if (data.error) reject(new Error(data.error)); else resolve(data.data ?? '');
    }
    signal.addEventListener('abort', cancel);
    bridge.addEventListener('message', receive);
    bridge.postMessage({ type: 'imageEdit', documentId, op, requestId, ...fields });
  });
}

const tools = [
  ['crop', '자르기', 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14'],
  ['resize', '크기 변경', 'M10 4H4v6m10 10h6v-6M4 4l16 16M14 4h6v6M4 14v6h6'],
  ['left', '왼쪽 90°', 'M3 4v6h6M3 10a9 9 0 1 1 2 8'],
  ['right', '오른쪽 90°', 'M21 4v6h-6m6 0a9 9 0 1 0-2 8'],
  ['half', '180°', 'M3 12a9 9 0 0 1 18 0M17 9l4 4 2-5M3 16h18'],
  ['flipX', '좌우 반전', 'M12 2v20M9 5v14H2zM15 5v14h7z'],
  ['flipY', '상하 반전', 'M2 12h20M5 9h14V2zM5 15h14v7z'],
  ['undo', '실행 취소', 'M9 4 3 10l6 6M3 10h11q7 0 7 9'],
  ['redo', '다시 실행', 'M15 4l6 6-6 6m6-6H10q-7 0-7 9'],
];

export async function editImage({ documentId, src, replace }: Target) {
  if (dismiss) return;
  const controller = new AbortController();
  const { signal } = controller;
  const dialog = document.createElement('dialog');
  dialog.className = 'image-editor';
  dialog.setAttribute('aria-label', t('이미지 편집'));
  dialog.innerHTML = uiHtml(`
    <header><h2>이미지 편집</h2><span class="ie-size"></span><button data-action="reset">초기화</button></header>
    <div class="ie-tools">${tools.map(([key, label, path]) => `
      <button data-action="${key}" title="${label}" aria-label="${label}">
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>
        ${key === 'undo' || key === 'redo' ? '' : label}
      </button>`).join('')}
    </div>
    <div class="ie-options" hidden>
      <div class="ie-ratios">
        <button data-ratio="0">자유</button><button data-ratio="1">1:1</button>
        <button data-ratio="${4/3}">4:3</button><button data-ratio="${16/9}">16:9</button>
      </div>
      <div class="ie-dimensions">
        <label>너비<input name="width" type="number" min="1" max="16384" required>px</label>
        <label>높이<input name="height" type="number" min="1" max="16384" required>px</label>
        <label><input name="lock" type="checkbox" checked>비율 유지</label>
        <label><input aria-label="크기 비율" name="percent" type="number" min="0.01" step="any">%</label>
      </div>
      <button data-action="discard">도구 취소</button><button data-action="confirm"></button>
    </div>
    <div class="ie-viewport">
      <div class="ie-stage" hidden><canvas></canvas><div class="ie-box" tabindex="0" aria-label="자르기 영역" hidden></div></div>
    </div>
    <footer><span role="status">이미지를 불러오는 중…</span>
      <button data-action="cancel">취소</button>
      <button data-action="apply" class="primary">${replace ? '적용' : '사본 저장'}</button>
    </footer>`);
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const button = (name: string) => find<HTMLButtonElement>('[data-action="' + name + '"]');
  const input = (name: string) => find<HTMLInputElement>('[name="' + name + '"]');
  const stage = find('.ie-stage'), viewport = find('.ie-viewport'), box = find('.ie-box');
  const canvas = find<HTMLCanvasElement>('canvas'), status = find('[role=status]');
  const width = input('width'), height = input('height'), percent = input('percent'), lock = input('lock');
  const toolbar = find('.ie-tools'), options = find('.ie-options');
  let busy = false;
  const observer = new ResizeObserver(layout);
  function close() {
    controller.abort();
    observer.disconnect();
    dialog.close();
    dialog.remove();
    canvas.width = canvas.height = 0;
    dismiss = undefined;
  }
  dismiss = close;
  // A toolbar control can lose focus when an edit disables it. Keep shortcuts in the modal.
  window.addEventListener('keydown', event => {
    event.stopPropagation();
    if (!busy) handleKey(event);
  }, { capture: true, signal });
  dialog.oncancel = event => { event.preventDefault(); if (!busy) close(); };
  button('cancel').onclick = close;
  button('apply').disabled = button('reset').disabled = toolbar.inert = true;
  document.body.append(dialog);
  dialog.showModal();

  let frame: Frame, original: Frame, rect: Rect;
  let display: Frame;
  let mode = '';
  let history: Frame[] = [], index = 0;
  const embedded = /^data:/i.test(src);
  const showError = (error: unknown) => {
    status.classList.add('ie-error');
    status.textContent = error instanceof Error ? error.message : t('이미지를 읽을 수 없습니다.');
  };
  let image: Awaited<ReturnType<typeof decodeImage>>;
  try {
    const url = embedded ? src : await request(documentId, 'read', { path: replace ? src : '' }, signal);
    if (signal.aborted) return;
    image = await decodeImage(url);
    if (signal.aborted) return;
  } catch (error) { showError(error); return; }
  original = frame = { width: image.source.naturalWidth, height: image.source.naturalHeight, matrix: new DOMMatrix() };
  history = [original];
  const dims = (f: Frame | Rect) => f.width + ' × ' + f.height;
  const setCrop = installCrop(stage, box, next => { rect = next; updateInfo(); });
  function layout() {
    const scale = Math.min((viewport.clientWidth - 48) / display.width, (viewport.clientHeight - 48) / display.height, 8);
    stage.style.width = Math.max(1, display.width * scale) + 'px';
    stage.style.height = Math.max(1, display.height * scale) + 'px';
  }
  function pending() {
    if (mode === 'crop') return crop(frame, rect);
    if (mode === 'resize') return resize(frame, { width: width.valueAsNumber, height: height.valueAsNumber });
    return frame;
  }
  function updateInfo() {
    button('confirm').disabled = button('apply').disabled = true;
    try {
      const result = pending();
      display = mode === 'resize' ? result : frame;
      layout();
      find('.ie-size').textContent = dims(original) + (result === original ? '' : ' → ' + dims(result)) + ' px';
      status.classList.remove('ie-error');
      status.textContent = mode === 'crop' ? t('모서리를 드래그해 자르고, 안쪽을 끌어 이동하세요.') :
        replace ? t('선택한 이미지만 변경됩니다.') : t('원본은 유지됩니다.');
      button('confirm').disabled = false;
      button('apply').disabled = frame === original && dims(result) === dims(original);
    } catch (error) { showError(error); }
  }
  function chooseRatio(btn: HTMLButtonElement) {
    for (const b of dialog.querySelectorAll('[data-ratio]')) b.setAttribute('aria-pressed', String(b === btn));
    setCrop(frame, Number(btn.dataset.ratio));
  }
  function showMode(next: string) {
    mode = next;
    options.hidden = !mode;
    box.hidden = find('.ie-ratios').hidden = mode !== 'crop';
    find('.ie-dimensions').hidden = mode !== 'resize';
    for (const name of ['crop', 'resize']) button(name).setAttribute('aria-pressed', String(mode === name));
    button('confirm').textContent = mode === 'crop' ? t('자르기 적용') : t('크기 적용');
    if (mode === 'crop') chooseRatio(find('[data-ratio]'));
    if (mode === 'resize') {
      width.value = String(frame.width); height.value = String(frame.height); percent.value = '100';
      width.select();
    }
    button('undo').disabled = !index && !mode;
    button('redo').disabled = index === history.length - 1 || !!mode;
    button('reset').disabled = frame === original && !mode;
    updateInfo();
  }
  function render() {
    frame = history[index];
    draw(canvas, image.source, frame, true);
    showMode('');
  }
  function push(next: Frame) {
    history.splice(++index, Infinity, next);
    render();
  }
  function confirm() {
    const result = pending();
    if (dims(result) === dims(frame)) showMode(''); else push(result);
  }
  function onResize(event: Event) {
    const scale = event.target === width ? width.valueAsNumber / frame.width :
      event.target === height ? height.valueAsNumber / frame.height : percent.valueAsNumber / 100;
    if (event.target === percent || lock.checked) {
      const pixels = (n: number) => scale > 0 ? String(Math.max(1, Math.round(n * scale))) : '';
      if (event.target !== width) width.value = pixels(frame.width);
      if (event.target !== height) height.value = pixels(frame.height);
    }
    if (event.target !== percent) percent.value = lock.checked && scale > 0 ? String(Number((scale * 100).toFixed(2))) : '';
    updateInfo();
  }
  width.oninput = height.oninput = percent.oninput = onResize;
  lock.onchange = () => { if (lock.checked) width.dispatchEvent(new Event('input')); else percent.value = ''; };

  async function save() {
    const result = pending();
    busy = true;
    dialog.inert = true;
    try {
      const url = await encodeImage(image.source, result, image.type);
      if (signal.aborted) return;
      if (replace && embedded) replace(url);
      else {
        const saved = await request(documentId, replace ? 'asset' : 'copy', { data: url.split(',')[1] }, signal);
        if (signal.aborted || !saved) return;
        if (replace) {
          if (!/^assets\/[\w-]+\.(png|jpg|webp)$/.test(saved)) throw new Error(t('이미지를 저장할 수 없습니다.'));
          replace(saved);
        }
      }
      close();
    } catch (error) { showError(error); }
    finally { busy = false; dialog.inert = false; }
  }
  dialog.onclick = event => {
    const btn = (event.target as Element).closest('button');
    if (!btn || busy || signal.aborted) return;
    const action = btn.dataset.action;
    try {
      if (btn.dataset.ratio) chooseRatio(btn);
      else if (action === 'apply') void save();
      else if (action === 'discard' || (action === 'undo' && mode)) showMode('');
      else if (action === 'undo' || action === 'redo') { index += action === 'undo' ? -1 : 1; render(); }
      else if (action === 'reset') { if (frame === original) showMode(''); else push(original); }
      else if (action === 'confirm') confirm();
      else if (action === 'crop' || action === 'resize') {
        if (mode === action) showMode('');
        else { if (mode) confirm(); showMode(action); }
      } else if (action && action !== 'cancel') {
        if (mode) confirm();
        push(transform(frame, action));
      }
    } catch (error) { showError(error); }
  };
  function handleKey(event: KeyboardEvent) {
    if (event.isComposing) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ['z', 'y', 's'].includes(key)) {
      event.preventDefault();
      button(key === 's' ? 'apply' : key === 'y' || event.shiftKey ? 'redo' : 'undo').click();
    } else if (key === 'escape' && mode) { event.preventDefault(); showMode(''); }
    else if (key === 'enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); button('confirm').click(); }
  }
  stage.hidden = toolbar.inert = false;
  observer.observe(viewport);
  render();
}
