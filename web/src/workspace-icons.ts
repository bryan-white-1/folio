const actions = {
  plus: 'M8 2.5v11M2.5 8h11',
  search: 'M11.5 6.5a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-1.4 3.6 4 4',
  path: 'M6 5V2h8v9h-3M2 5h8v9H2Z',
  focus: 'M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4',
  bold: 'M4.5 2.5H9a2.7 2.7 0 0 1 0 5.4H4.5Zm0 5.4h5a2.8 2.8 0 0 1 0 5.6h-5Z',
  italic: 'M7 2.5h6m-10 11h6m1-11-4 11',
  strike: 'M12 4.5C11 1 4 1.5 4 5c0 1.4 1 2 3 3m2 0c2.2.6 3 1.4 3 2.8 0 3.7-7.3 3.8-8.2.6M1.5 8h13',
  bullet: 'M2 3.5h.4M6 3.5h8M2 8h.4M6 8h8M2 12.5h.4M6 12.5h8',
  quote: 'M1.5 4h5v5q0 3-4 4m-1-9v5h5m3-5h5v5q0 3-4 4m-1-9v5h5',
  link: 'M6 5 8 3a3.5 3.5 0 1 1 5 5l-2 2m-1 1-2 2a3.5 3.5 0 1 1-5-5l2-2m.5 4.5 5-5',
  table: 'M1.5 2h13v12h-13ZM2 6h12M2 10h12M6 2v12m4-12v12',
  undo: 'M2 3v5h5M2 8l3-3a5.5 5.5 0 0 1 8.3 7',
  redo: 'M14 3v5H9m5 0-3-3a5.5 5.5 0 0 0-8.3 7',
  folders: 'M4.5 10V3a1 1 0 0 1 1-1h3l1.5 1.75h3.5a1 1 0 0 1 1 1V10a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1ZM1.5 5v7a2 2 0 0 0 2 2h8',
  outline: 'M2 3h1m3 0h8M2 6v6h3M2 8h3m3 0h6m-6 4h5',
  newText: 'M9 14H2V2h7l3 3v2M8.5 2v4H12M5 9h3m4 0v6m-3-3h6',
  save: 'M2 2h9l3 3v9H2zM5 2v4h5V2M5 14V9h6v5',
  saveAll: 'M4 1h8l3 3v8H4zM7 1v4h4V1M1 4v11h11',
  recent: 'M1.5 7A6.5 6.5 0 1 1 3 12M1.5 3v4h4M8 4.5V8l2.5 1.5',
  code: 'm4 5-3 3 3 3m8-6 3 3-3 3M9.5 2l-3 12',
  image: 'M1.5 2.5h13v11h-13z M2 12l4-5 3 3 2-2 3 4M11 5.5h.1',
  export: 'M8 2H2v12h6m-2-6h9m-3-3 3 3-3 3',
  plain: 'M3 3h10M8 3v7m-3 3h4m2-3 4 4m0-4-4 4',
  sidebar: 'M1.5 2.5h13v11h-13zM6 3v10',
  theme: 'M8 1.5a6.5 6.5 0 0 0 0 13c3 0-1-5 3-5 6 0 4-8-3-8ZM4.5 7h.2M7 4.7h.2M11 5.5h.2',
  book: 'M8 4Q5 2 1 3v10q4-1 7 1 3-2 7-1V3Q11 2 8 4v10',
  previous: 'M10 4 6 8l4 4',
  next: 'm6 4 4 4-4 4',
  down: 'm4 6 4 4 4-4',
  matchUp: 'M8 14V2m-5 5 5-5 5 5',
  matchDown: 'M8 2v12m-5-5 5 5 5-5',
  selectMatches: 'm1.5 4 1.5 1.5 2.5-3M8 4h6m-12.5 7 1.5 1.5 2.5-3M8 11h6',
  close: 'm4 4 8 8m0-8-8 8',
  refresh: 'M13 6a5.2 5.2 0 1 0 .1 3.8M13 2.5V6H9.5',
  reveal: 'M8 1v2m0 10v2M1 8h2m10 0h2M13 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM9.5 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  settings: 'm6.8 1.5-.5 1.7-1.2.7-1.8-.3-1.2 2 1.2 1.4v1.9l-1.2 1.4 1.2 2 1.8-.3 1.2.7.5 1.8h2.4l.5-1.8 1.2-.7 1.8.3 1.2-2-1.2-1.4V7l1.2-1.4-1.2-2-1.8.3-1.2-.7-.5-1.7zM10.2 8a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0Z',
  more: 'M3 8h.2M8 8h.2M13 8h.2',
  star: 'M8 1.4 10 5.6l4.6.7-3.3 3.2.8 4.6L8 12l-4.1 2.1.8-4.6-3.3-3.2L6 5.6Z',
} as const;

export function actionIcon(name: keyof typeof actions) {
  return `<svg class="workspace-action-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="${actions[name]}"/></svg>`;
}

// These paths share a 24-unit grid. The M stays independent of the document font.
const sheet = 'M6 2.25h8L20 8v12a1.75 1.75 0 0 1-1.75 1.75H6A2 2 0 0 1 4 19.75V4.25a2 2 0 0 1 2-2ZM14 2.25V7a1 1 0 0 0 1 1h5';
const frame = 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z';
const folder = 'M2 18.5V5.75a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9.75a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z';
const glyphs = {
  markdown: sheet + 'M8.5 18v-6.5L12 16l3.5-4.5V18',
  text: sheet + 'M8 8h2M8 12.5h8M8 17h6',
  code: 'M7 6.5 1.75 12 7 17.5M17 6.5l5.25 5.5L17 17.5M14.5 3l-5 18',
  component: frame + 'M3 9h18M10 9v12',
  json: 'M9 3H7a2 2 0 0 0-2 2v4q0 3-3 3 3 0 3 3v4a2 2 0 0 0 2 2h2M15 3h2a2 2 0 0 1 2 2v4q0 3 3 3-3 0-3 3v4a2 2 0 0 1-2 2h-2',
  yaml: 'M3 4v13q0 2 2 2h2M3 8q0 3 3 3h1M9 4h12M12 11h9M12 19h9',
  html: frame + 'M3 9h18',
  style: 'M3 11l8 8 5-5-2-2 6.75-6.25a2 2 0 0 0-3-3L11.5 9.5l-2-2ZM5 13l-3 5 4.5 4.25 3-5M5 20l1.5-2',
  image: frame + 'M3 17l5-5 4 4 5-6 4 4M10 8.25a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 0 1 3.5 0Z',
  vector: 'M3 3l4.5 15L15 20l5-5-2-7.5L3 3Zm0 0 7 7m3.5 1.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM14.75 20l2.5 2.25 5-5L20 14.75',
  other: sheet,
  folder,
  folderOpen: 'M2 18V5.75a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2V11M2 18.5l3-6a2 2 0 0 1 2-1.5h14a1.25 1.25 0 0 1 1 1.75l-3 6.5a2 2 0 0 1-2 1.25H4a2 2 0 0 1-2-2Z',
  folderLink: folder + 'M7 16v-1q0-2 2-2h7m-3-3 3 3-3 3',
} as const;

function fileType(name: string, kind?: string) {
  const dot = name.lastIndexOf('.');
  const ext = dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
  if (ext === 'svg') return 'vector';
  if (kind === 'image' || /^(png|jpe?g|jfif|gif|webp|bmp)$/.test(ext)) return 'image';
  if (kind === 'markdown' || ext === 'md' || ext === 'markdown') return 'markdown';
  if (ext === 'txt' || ext === 'log') return 'text';
  if (ext === 'jsx' || ext === 'tsx') return 'component';
  if (ext === 'json' || ext === 'jsonc') return 'json';
  if (ext === 'yml' || ext === 'yaml') return 'yaml';
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'css' || ext === 'scss') return 'style';
  if (/^([cm]?[jt]s|pyw?|java|c|h|cpp|cc|cxx|hpp|hh|hxx)$/.test(ext)) return 'code';
  return 'other';
}

function glyph(type: keyof typeof glyphs) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `workspace-file-icon icon-${type}`);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(svg.namespaceURI!, 'path');
  path.setAttribute('d', glyphs[type]);
  svg.append(path);
  return svg;
}

export function fileIcon(name: string, kind?: string) {
  return glyph(fileType(name, kind));
}

export function folderIcon(open: boolean, link = false) {
  return glyph(link ? 'folderLink' : open ? 'folderOpen' : 'folder');
}
