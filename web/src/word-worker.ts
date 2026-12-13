import { buildWord, type WordInput, type PictureSource } from './word-export';
import type { Picture } from './word-media';

type MediaReply = { type: 'picture'; picture?: Picture; error?: string };
let resolveMedia: ((reply: MediaReply) => void) | undefined;

function loadPicture(kind: PictureSource, source: string) {
  // Conversion visits media in document order, with one outstanding request.
  return new Promise<Picture>((resolve, reject) => {
    resolveMedia = reply => reply.picture ? resolve(reply.picture) : reject(new Error(reply.error));
    self.postMessage({ type: 'read', kind, source });
  });
}

self.onmessage = async ({ data }: MessageEvent<MediaReply | { type: 'start'; input: WordInput }>) => {
  if (data.type === 'picture') {
    const done = resolveMedia; resolveMedia = undefined; done?.(data);
    return;
  }
  try { self.postMessage({ type: 'done', ...await buildWord(data.input, loadPicture) }); }
  catch (error) { self.postMessage({ type: 'failed', message: error instanceof Error ? error.message : String(error) }); }
};
