import { cleanSvg, diagramMessage, renderDiagram, type Diagram } from './mermaid-renderer';
import { t } from './i18n';

type Raster = { type: 'png' | 'jpg' | 'gif' | 'bmp'; data: Uint8Array };
export type Picture = { width: number; height: number } & (Raster | { type: 'svg'; data: Uint8Array; fallback: Raster });
const invalid = () => new Error(t('이미지를 읽을 수 없습니다.'));

async function withImage<T>(blob: Blob, use: (image: HTMLImageElement) => Promise<T>) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw invalid();
    return await use(image);
  } finally { URL.revokeObjectURL(url); }
}

async function png(image: HTMLImageElement, width: number, height: number, white: boolean): Promise<Raster> {
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw invalid();
  if (white) { ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(invalid()), 'image/png'));
  return { type: 'png', data: new Uint8Array(await blob.arrayBuffer()) };
}

async function svgPicture(diagram: Diagram, white: boolean): Promise<Picture> {
  const { width, height } = diagram;
  const svg = new DOMParser().parseFromString(diagram.svg, 'image/svg+xml').documentElement;
  svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
  if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  if (white) {
    const rect = svg.ownerDocument.createElementNS(svg.namespaceURI, 'rect');
    const [x, y, w, h] = svg.getAttribute('viewBox')!.split(/[\s,]+/);
    for (const [key, value] of Object.entries({ x, y, width: w, height: h, fill: '#ffffff' })) rect.setAttribute(key, value);
    svg.prepend(rect);
  }
  const data = new TextEncoder().encode(new XMLSerializer().serializeToString(svg));
  const fallback = await withImage(new Blob([data], { type: 'image/svg+xml' }), image => png(image, width * 2, height * 2, white));
  return { type: 'svg', data, fallback, width, height };
}

export async function readPicture(url: string, readLocal: (path: string) => Promise<string>): Promise<Picture> {
  if (!/^data:/i.test(url)) {
    if (!url || /^(?:[a-z][\w+.-]*:|[\\/#])/i.test(url)) throw invalid();
    url = await readLocal(url);
  }
  const comma = url.indexOf(',');
  const match = /^data:image\/(png|jpe?g|gif|bmp|webp|svg\+xml);base64$/i.exec(url.slice(0, comma));
  if (!match) throw invalid();
  const fragment = url.indexOf('#', comma);
  const raw = atob(url.slice(comma + 1, fragment < 0 ? undefined : fragment));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  if (match[1].toLowerCase() === 'svg+xml') return svgPicture(await cleanSvg(new TextDecoder().decode(bytes)), false);
  const type = raw.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : raw.startsWith('\xff\xd8\xff') ? 'jpg'
    : /^GIF8[79]a/.test(raw) ? 'gif' : raw.startsWith('BM') ? 'bmp'
    : raw.startsWith('RIFF') && raw.slice(8, 12) === 'WEBP' ? 'webp' : undefined;
  if (!type) throw invalid();
  return withImage(new Blob([bytes], { type: 'image/' + (type === 'jpg' ? 'jpeg' : type) }), async image => {
    const width = image.naturalWidth, height = image.naturalHeight;
    const media: Raster = type === 'webp' ? await png(image, width, height, false) : { type, data: bytes };
    return { ...media, width, height };
  });
}

export async function diagramPicture(source: string) {
  try { return await svgPicture(await renderDiagram(source, 'light', () => true, true), true); }
  catch (error) { throw new Error(diagramMessage(error)); }
}
