import { t } from './i18n';

export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };
// Each history entry maps original pixels to the current output. Keep a single decoded source.
export type Frame = Size & { matrix: DOMMatrix };

export function checkSize({ width, height }: Size) {
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 16384) || width * height > 32_000_000)
    throw new Error(t('가로·세로 1~16,384px, 총 3,200만 픽셀 이내로 설정하세요.'));
}

export function transform(frame: Frame, action: string): Frame {
  const { width: w, height: h, matrix } = frame;
  let m: DOMMatrix;
  switch (action) {
    case 'left': m = new DOMMatrix([0, -1, 1, 0, 0, w]); break;
    case 'right': m = new DOMMatrix([0, 1, -1, 0, h, 0]); break;
    case 'half': m = new DOMMatrix([-1, 0, 0, -1, w, h]); break;
    case 'flipX': m = new DOMMatrix([-1, 0, 0, 1, w, 0]); break;
    case 'flipY': m = new DOMMatrix([1, 0, 0, -1, 0, h]); break;
    default: return frame;
  }
  const swap = action === 'left' || action === 'right';
  return { width: swap ? h : w, height: swap ? w : h, matrix: m.multiply(matrix) };
}

export function resize(frame: Frame, size: Size): Frame {
  checkSize(size);
  return { ...size, matrix: new DOMMatrix().scale(size.width / frame.width, size.height / frame.height).multiply(frame.matrix) };
}

export function crop(frame: Frame, { x, y, width, height }: Rect): Frame {
  return { width, height, matrix: new DOMMatrix().translate(-x, -y).multiply(frame.matrix) };
}

export function draw(canvas: HTMLCanvasElement, source: HTMLImageElement, frame: Frame, preview = false) {
  const { width, height, matrix } = frame;
  const scale = preview ? Math.min(1, 1800 / Math.max(width, height)) : 1;
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t('이미지를 읽을 수 없습니다.'));
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
  ctx.drawImage(source, 0, 0);
}

const maxBytes = 20 * 1024 * 1024;
const unsupported = () => new Error(t('정지된 PNG·JPEG·WebP 이미지만 편집할 수 있습니다.'));

export function editableSource(src: string) {
  if (/^data:/i.test(src)) return /^data:image\/(png|jpeg|webp);base64,/i.test(src);
  return !/^(?:[a-z][\w+.-]*:|[\\/#])/i.test(src) && /\.(png|jpe?g|jfif|webp)$/i.test(src.split(/[?#]/)[0]);
}

export async function decodeImage(url: string) {
  const match = /^data:(image\/(png|jpeg|webp));base64,/i.exec(url);
  if (!match) throw unsupported();
  const data = url.slice(match[0].length).split('#')[0];
  if (data.length > Math.ceil(maxBytes / 3) * 4) throw new Error(t('이미지는 20MB 이하로 삽입하세요'));
  const raw = atob(data);
  if (raw.length > maxBytes) throw new Error(t('이미지는 20MB 이하로 삽입하세요'));
  const type = match[1].toLowerCase();
  if (type === 'image/webp') {
    if (!raw.startsWith('RIFF') || raw.slice(8, 12) !== 'WEBP' ||
        (raw.slice(12, 16) === 'VP8X' && (raw.charCodeAt(20) & 2))) throw unsupported();
  } else if (type === 'image/png') {
    if (!raw.startsWith('\x89PNG\r\n\x1a\n')) throw unsupported();
    // APNG declares acTL before its first IDAT chunk.
    for (let p = 8; p + 8 <= raw.length;) {
      const name = raw.slice(p + 4, p + 8);
      if (name === 'IDAT') break;
      if (name === 'acTL') throw unsupported();
      p += 12 + raw.charCodeAt(p) * 2 ** 24 + (raw.charCodeAt(p + 1) << 16) + (raw.charCodeAt(p + 2) << 8) + raw.charCodeAt(p + 3);
    }
  } else if (!raw.startsWith('\xff\xd8\xff')) throw unsupported();
  const source = new Image();
  source.src = url;
  await source.decode();
  checkSize({ width: source.naturalWidth, height: source.naturalHeight });
  return { source, type };
}

export async function encodeImage(source: HTMLImageElement, frame: Frame, type: string) {
  const canvas = document.createElement('canvas');
  try {
    draw(canvas, source, frame);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.94));
    if (!blob || blob.type !== type) throw new Error(t('이미지를 저장할 수 없습니다.'));
    if (blob.size > maxBytes) throw new Error(t('이미지는 20MB 이하로 삽입하세요'));
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } finally { canvas.width = canvas.height = 0; }
}
