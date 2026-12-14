import DOMPurify from 'dompurify';
import { t } from './i18n';
import './html-preview.css';

export type HtmlView = 'preview' | 'source' | 'split';

// Parse without a browsing context. Only the sandbox receives the serialized
// copy. The document model and CodeMirror always keep the exact source.
function previewMarkup(text: string, id: string, local: boolean) {
  const root = document.implementation.createHTMLDocument('').documentElement;
  root.innerHTML = text;
  DOMPurify.sanitize(root, {
    IN_PLACE: true, WHOLE_DOCUMENT: true, USE_PROFILES: { html: true, svg: true, svgFilters: true },
    ADD_TAGS: ['link'],
    FORBID_TAGS: ['base', 'meta', 'template', 'noscript', 'iframe', 'object', 'embed', 'script', 'foreignObject'],
    FORBID_ATTR: ['action', 'formaction', 'target', 'ping', 'autofocus', 'contenteditable', 'xlink:href', 'download'],
  });
  for (const el of root.querySelectorAll('link, [href]')) {
    if (el.localName !== 'link') el.removeAttribute('href');
    else if (el.getAttribute('rel')?.trim().toLowerCase() !== 'stylesheet') el.remove();
  }
  // The native host only serves resources under the active document's ID.
  const base = local && /^[a-z0-9_-]+$/i.test(id) ? `https://html.folio.invalid/${id}/` : '';
  const head = root.querySelector('head')!;
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = `default-src 'none'; base-uri ${base || "'none'"}; form-action 'none'; style-src 'unsafe-inline' ${base}; img-src data: ${base}`;
  if (base) {
    const url = document.createElement('base');
    url.href = base;
    head.prepend(url);
  }
  head.prepend(policy);
  return '<!doctype html>' + root.outerHTML;
}

export function createHtmlPreview(local: boolean) {
  const frame = document.querySelector<HTMLIFrameElement>('#html-preview')!;
  let last: string | undefined;
  let top = 0;
  // Only the parent installs handlers. No script permissions are granted
  // to the frame. Keep selection, scrolling and Ctrl+C native to the page.
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc || frame.hidden || doc.URL !== 'about:srcdoc') return;
    doc.defaultView?.scrollTo({ top, behavior: 'instant' });
    doc.addEventListener('scroll', () => {
      if (doc === frame.contentDocument && !frame.hidden) top = doc.defaultView?.scrollY ?? 0;
    });
    doc.addEventListener('keydown', e => {
      if (!e.ctrlKey || e.altKey || !['s', 'o', 'n', 'f', 'h', 'm', 'w', 'tab'].includes(e.key.toLowerCase())) return;
      const shortcut = new KeyboardEvent('keydown', { key: e.key, ctrlKey: true, shiftKey: e.shiftKey, bubbles: true, cancelable: true });
      if (!frame.dispatchEvent(shortcut)) e.preventDefault();
    });
  });
  function clear(scroll = 0) {
    top = scroll;
    last = undefined;
    frame.hidden = true;
    frame.removeAttribute('srcdoc');
  }
  function show(text: string, id: string, force = false) {
    if (!force && text === last) return;
    last = text;
    try {
      frame.srcdoc = previewMarkup(text, id, local);
    } catch {
      frame.srcdoc = t('HTML 미리보기를 만들 수 없습니다. 원문을 확인하세요.');
    }
    frame.hidden = false;
  }
  return { clear, show, get scroll() { return top; } };
}
