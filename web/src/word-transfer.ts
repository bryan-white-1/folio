import { exportWord } from './word-client';
import { t, tr } from './i18n';

type Reply = { type: string; requestId?: string; sequence?: number; data?: string; error?: string };
type Bridge = {
  postMessage(packet: unknown): void;
  addEventListener(type: string, listener: (event: MessageEvent<Reply>) => void): void;
  removeEventListener(type: string, listener: (event: MessageEvent<Reply>) => void): void;
};

export async function writeWord(bridge: Bridge, requestId: string, documentId: string, text: string) {
  let sequence = 0;
  let pending: ((reply: Reply) => void) | undefined;
  const post = (op: string, fields: object = {}) => bridge.postMessage({ type: 'wordExport', requestId, documentId, sequence, op, ...fields });
  const receive = ({ data }: MessageEvent<Reply>) => {
    if (data.type === 'wordReply' && data.requestId === requestId && data.sequence === sequence) pending?.(data);
  };
  function request(op: string, fields: object) {
    sequence++;
    return new Promise<Reply>((resolve, reject) => {
      const timeout = setTimeout(() => { pending = undefined; reject(new Error(t('Word 문서 전송 오류'))); }, 60000);
      pending = reply => {
        clearTimeout(timeout); pending = undefined;
        if (reply.error) reject(new Error(reply.error)); else resolve(reply);
      };
      post(op, fields);
    });
  }
  bridge.addEventListener('message', receive);
  const heartbeat = setInterval(() => post('heartbeat'), 15000);
  try {
    const { blob, warnings } = await exportWord(text, async path => (await request('image', { path })).data ?? '');
    const chunkSize = 192 * 1024;
    for (let offset = 0; offset < blob.size; offset += chunkSize) {
      const chunk = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer());
      let binary = '';
      for (let i = 0; i < chunk.length; i += 8192) binary += String.fromCharCode(...chunk.subarray(i, i + 8192));
      await request('chunk', { offset, data: btoa(binary) });
    }
    const summary = warnings.length ? [tr`대체된 항목 ${warnings.length}개`, ...warnings.slice(0, 12)].join('\n') : '';
    await request('finish', { size: blob.size, warnings: summary });
  } finally {
    clearInterval(heartbeat);
    bridge.removeEventListener('message', receive);
  }
}
