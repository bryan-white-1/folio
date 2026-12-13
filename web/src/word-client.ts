import { cachedMarkdownTree } from './markdown-tree';
import { diagramPicture, readPicture } from './word-media';
import { t } from './i18n';
import type { PictureSource, WordInput } from './word-export';

type Result = { blob: Blob; warnings: string[] };
type WorkerPacket = { type: 'read'; kind: PictureSource; source: string } | { type: 'failed'; message: string } | ({ type: 'done' } & Result);

export async function exportWord(text: string, readLocal: (path: string) => Promise<string>) {
  const worker = new Worker(new URL('./word-worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Result>((resolve, reject) => {
      worker.onerror = e => reject(new Error(e.message || t('Word 문서 전송 오류')));
      worker.onmessageerror = () => reject(new Error(t('Word 문서 전송 오류')));
      worker.onmessage = async ({ data }: MessageEvent<WorkerPacket>) => {
        if (data.type === 'done') { resolve(data); return; }
        if (data.type === 'failed') { reject(new Error(data.message)); return; }
        try {
          const picture = data.kind === 'diagram' ? await diagramPicture(data.source) : await readPicture(data.source, readLocal);
          const buffers = [picture.data.buffer as ArrayBuffer];
          if (picture.type === 'svg') buffers.push(picture.fallback.data.buffer as ArrayBuffer);
          worker.postMessage({ type: 'picture', picture }, buffers);
        } catch (error) { worker.postMessage({ type: 'picture', error: error instanceof Error ? error.message : String(error) }); }
      };
      const input: WordInput = { text, tree: cachedMarkdownTree(text), imageLabel: t('이미지'), diagramLabel: t('Mermaid 다이어그램') };
      worker.postMessage({ type: 'start', input });
    });
  } finally { worker.terminate(); }
}
