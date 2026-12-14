import type { Rect, Size } from './image-transform';

type Point = { x: number; y: number };
const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));

export function installCrop(stage: HTMLElement, box: HTMLElement, changed: (rect: Rect) => void) {
  let size: Size, rect: Rect, ratio = 0;
  let drag: { id: number; mode: string; start: Point; anchor: Point; before: Rect } | undefined;
  for (const corner of ['nw', 'ne', 'se', 'sw']) {
    const handle = document.createElement('i');
    handle.dataset.corner = corner;
    box.append(handle);
  }

  function paint(next: Rect) {
    rect = next;
    Object.assign(box.style, {
      left: rect.x / size.width * 100 + '%', top: rect.y / size.height * 100 + '%',
      width: rect.width / size.width * 100 + '%', height: rect.height / size.height * 100 + '%',
    });
    changed(rect);
  }
  function fit(w: number, h: number) {
    if (ratio) {
      w = Math.min(w, h * ratio);
      h = w / ratio;
    }
    return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
  }
  function point(e: PointerEvent) {
    const bounds = stage.getBoundingClientRect();
    return { x: clamp((e.clientX - bounds.left) * size.width / bounds.width, size.width),
      y: clamp((e.clientY - bounds.top) * size.height / bounds.height, size.height) };
  }
  function move(before: Rect, dx: number, dy: number) {
    paint({ ...before, x: clamp(before.x + dx, size.width - before.width), y: clamp(before.y + dy, size.height - before.height) });
  }
  stage.onpointerdown = e => {
    if (box.hidden || drag || e.button !== 0) return;
    e.preventDefault();
    const target = e.target as HTMLElement;
    const mode = target.dataset.corner ?? (target === box ? 'move' : 'new');
    const start = point(e);
    const anchor = mode === 'new' ? start : {
      x: rect.x + (mode.includes('w') ? rect.width : 0),
      y: rect.y + (mode.includes('n') ? rect.height : 0),
    };
    drag = { id: e.pointerId, mode, start, before: rect, anchor };
    stage.setPointerCapture(e.pointerId);
    box.focus({ preventScroll: true });
  };
  stage.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const { start, mode, anchor, before } = drag;
    const p = point(e);
    if (mode === 'move') return move(before, p.x - start.x, p.y - start.y);
    const dx = p.x - anchor.x, dy = p.y - anchor.y;
    if (!dx || !dy) return;
    const { width, height } = fit(Math.abs(dx), Math.abs(dy));
    paint({ x: anchor.x - (dx < 0 ? width : 0), y: anchor.y - (dy < 0 ? height : 0), width, height });
  };
  stage.onpointerup = e => { if (drag?.id === e.pointerId) drag = undefined; };
  stage.onlostpointercapture = e => {
    if (drag?.id === e.pointerId) { paint(drag.before); drag = undefined; }
  };
  box.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const delta = e.shiftKey ? 10 : 1;
    move(rect, e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0,
      e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0);
  };
  return (frame: Size, aspect: number) => {
    drag = undefined;
    size = frame;
    ratio = aspect;
    const { width, height } = fit(size.width * 0.8, size.height * 0.8);
    paint({ width, height, x: Math.floor((size.width - width) / 2), y: Math.floor((size.height - height) / 2) });
  };
}
