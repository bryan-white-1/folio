import { language, t, tr, translateUi } from './i18n';
import GithubSlugger from 'github-slugger';
import { Editor, rootCtx, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, remarkStringifyOptionsCtx, parserCtx, serializerCtx } from '@milkdown/kit/core';
import { defaultHandlers } from 'mdast-util-to-markdown';
import { commonmark, toggleStrongCommand, toggleEmphasisCommand, wrapInBulletListCommand, wrapInBlockquoteCommand, createCodeBlockCommand } from '@milkdown/kit/preset/commonmark';
import { gfm, toggleStrikethroughCommand, insertTableCommand } from '@milkdown/kit/preset/gfm';
import { $prose, callCommand, getMarkdown, replaceAll, insert } from '@milkdown/kit/utils';
import { AllSelection, Plugin, TextSelection, Selection, EditorState as ProseState, type Command } from '@milkdown/kit/prose/state';
import { Fragment, Slice, type Node as ProseNode } from '@milkdown/kit/prose/model';
import { GapCursor, gapCursor } from '@milkdown/kit/prose/gapcursor';
import { createParagraphNear } from '@milkdown/kit/prose/commands';
import '@milkdown/kit/prose/gapcursor/style/gapcursor.css';
import type { EditorView as ProseEditorView } from '@milkdown/kit/prose/view';
import { columnResizing, columnResizingPluginKey, CellSelection, goToNextCell } from '@milkdown/kit/prose/tables';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, HighlightStyle, indentUnit, bracketMatching } from '@codemirror/language';
import { closeSearchPanel, search, searchKeymap } from '@codemirror/search';
import { createSourceSearch, openSourceSearch } from './source-search';
import { analyze, codeBlocks, DocumentModel, type Heading, type TextChange } from './document';
import { codeBlockView } from './mermaid-node-view';
import { refreshDiagrams } from './mermaid-renderer';
import { dismissDiagramViewer } from './mermaid-viewer';
import { welcome } from './welcome';
import { frontmatter, preserveSyntax, rawInline, rawBlock } from './preserved-markdown';
import { textColor, colorHandler, renderedColorStatus, setTextColor } from './text-color';
import { sourceColorStatus, sourceColorChanges, stripTextColors } from './text-color-markdown';
import { configureLayout, layoutConstraints } from './layout-schema';
import { imageNodeView } from './image-node-view';
import { installImagePreview } from './image-preview';
import { createHtmlPreview, type HtmlView } from './html-preview';
import { dismissImageEditor } from './image-editor';
import './style.css';
import './layout.css';
import './mermaid.css';
import { renderedHeadingStatus, sourceHeadingStatus, sourceHeadingChanges, sourceTableInsertionAllowed, setHeading } from './heading-commands';
import { tableContext, tableCommand, nextTableCell, appendTableRowAtEnd, emptyTableMarkdown, validTableSize, type TableAction } from './table-commands';
import { FormatToolbar } from './format-toolbar';
import { tableClipboard, serializeTableSelection } from './table-clipboard';
import { sourceTaskStatus, sourceTaskChanges, renderedTaskStatus, toggleTaskList } from './task-commands';
import { configureListIndent, listKey } from './list-commands';
import { removeCodeBlocks, selectedCodeBlocks, sourceCodeBlocks, sourceCodeRemoval } from './code-commands';
import { installImageClipboard } from './image-clipboard';
import { RenderedSearch, renderedSearchPlugin } from './rendered-search';
import { installNativeShell } from './native-shell';
import { fileIcon } from './workspace-icons';
import { blocksInRange, imageDestinations } from './markdown-tree';
import { applyFontFamily } from './font-settings';
import { tags } from '@lezer/highlight';
import { documentKind, detectLanguage, languageExtension, languages, languageLabels, type TextLanguage } from './text-language';
import './workspace.css';

type HostPacket = { type: string; [key: string]: any };
type WebViewBridge = { postMessage(data: unknown): void; addEventListener(type: string, cb: (event: MessageEvent<HostPacket>) => void): void; removeEventListener(type: string, cb: (event: MessageEvent<HostPacket>) => void): void };
declare global { interface Window { chrome?: { webview?: WebViewBridge }; folio: { receive(packet: HostPacket): Promise<void>; snapshot(): object } } }
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const bridge = window.chrome?.webview;
document.documentElement.lang = language;
translateUi(document.body);
const getSaveFolder = installNativeShell(bridge, exportWithoutColor);
$('editor-file-icon').append(fileIcon('.md'));
const imagePreview = installImagePreview();
const nativeHtml = !!bridge && new URLSearchParams(location.search).get('native') === '1';
const htmlPreview = createHtmlPreview(nativeHtml);
let htmlView: HtmlView | undefined;
document.documentElement.dataset.host = bridge ? 'windows' : 'browser';
let model = new DocumentModel();
let kind: 'markdown' | 'text' | 'image' = 'markdown';
let textLanguage: TextLanguage = 'markdown', languageOverride = false, wrap = true, indentation = '    ';
let fileBom = false, fileNewline = '\n';
const languageConfig = new Compartment(), wrapConfig = new Compartment(), indentConfig = new Compartment();
type Session = { model: DocumentModel; mode: 'rendered' | 'source'; kind: 'markdown' | 'text'; language: TextLanguage; override: boolean; wrap: boolean; indentation: string; source: EditorState; rendered: ReturnType<Selection['toJSON']> | null; scroll: number; sourceTop: number; sourceLeft: number };
const sessions = new Map<string, Session & { htmlView?: HtmlView; htmlScroll: number }>();
let documentId = 'welcome';
let mode: 'rendered' | 'source' = 'rendered';
let editor: Editor;
let renderedSearch: RenderedSearch | undefined;
type FormatTarget = { documentId: string; mode: 'source' | 'rendered'; text: string; from: number; to: number; doc?: ProseNode; selection?: Selection };
let pendingImage: { requestId: string; target: FormatTarget } | null = null;
let formatToolbar: FormatToolbar<FormatTarget> | undefined;
let renderedBatch: { first: number; last: number } | undefined;
let baseline: ProseNode | null = null;
let syncing = false;
let composing = false;
let headings: Heading[] = [];
let updateTimer: ReturnType<typeof setTimeout>;
let lastHeadingId: string | null = null;
let cachedRevision = -1;
let cachedAnalysis: ReturnType<typeof analyze>;
function analysis() { if (kind !== 'markdown') return { headings: [], protectedReason: null, images: [] }; if (cachedRevision !== model.revision) { cachedAnalysis = analyze(model.text); cachedRevision = model.revision; } return cachedAnalysis; }
const send = (packet: HostPacket) => bridge?.postMessage({ ...packet, documentId });
const snapshot = () => ({ text: model.fileText(), revision: model.revision, dirty: model.dirty, documentId, images: analysis().images, kind, language: textLanguage, languageOverride, wrap, indentation });

const sourceHighlight = HighlightStyle.define([
  ...defaultHighlightStyle.specs,
  { tag: tags.keyword, color: 'var(--syntax-keyword)' },
  { tag: tags.tagName, color: 'var(--syntax-keyword)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--syntax-string)' },
  { tag: [tags.comment, tags.meta], color: 'var(--syntax-comment)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syntax-number)' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName), tags.typeName, tags.className], color: 'var(--syntax-function)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--syntax-property)' },
]);
function createSourceState(filename: string): EditorState {
  return EditorState.create({ doc: model.text, selection: { anchor: model.cursor }, extensions: [
    lineNumbers(), highlightActiveLine(), drawSelection(), languageConfig.of(languageExtension(textLanguage, filename)), bracketMatching(), indentConfig.of(indentUnit.of(indentation)), syntaxHighlighting(sourceHighlight),
    EditorState.allowMultipleSelections.of(true), search({ createPanel: createSourceSearch }),
    keymap.of([...defaultKeymap, indentWithTab, ...searchKeymap]), wrapConfig.of(wrap ? EditorView.lineWrapping : []),
    EditorView.contentAttributes.of({ 'aria-label': t('Markdown 원문'), spellcheck: 'false' }),
    EditorView.updateListener.of(update => {
      if (syncing || kind === 'image') return;
      if (update.docChanged) {
        const replacing = update.transactions.some(tr => tr.isUserEvent('input.replace'));
        const changes: TextChange[] = [];
        update.changes.iterChanges((from, to, _a, _b, insert) => changes.push({ from, to, insert: insert.toString() }));
        if (replacing) model.breakGroup();
        model.change(update.state.doc.toString(), 'source', update.state.selection.main.head, Date.now(), changes);
        if (replacing) model.breakGroup();
        schedulePublish();
      }
      if (update.selectionSet) { model.cursor = update.state.selection.main.head; selectHeading(model.cursor); }
      if (update.selectionSet && !update.docChanged && kind === 'markdown') {
        formatToolbar?.update(); updateCommandButtons();
      }
      updateTextStatus();
    }),
  ] });
}
const source = new EditorView({ parent: $('source-editor'), state: createSourceState('') });

const textTools = document.createElement('div'); textTools.className = 'text-tools'; textTools.hidden = true;
const languageSelect = document.createElement('select'); languageSelect.setAttribute('aria-label', t('구문 강조 언어'));
for (const value of languages) { const option = document.createElement('option'); option.value = value; option.textContent = languageLabels[value]; languageSelect.append(option); }
const wrapButton = document.createElement('button'); wrapButton.textContent = t('자동 줄바꿈');
const indentSelect = document.createElement('select'); indentSelect.setAttribute('aria-label', t('들여쓰기'));
for (const [value, label] of [['  ', 'Spaces: 2'], ['    ', 'Spaces: 4'], ['\t', 'Tab']]) { const option = document.createElement('option'); option.value = value; option.textContent = label; indentSelect.append(option); }
const lineButton = document.createElement('button'); lineButton.textContent = t('줄 이동');
const textUndo = document.createElement('button'), textRedo = document.createElement('button');
textUndo.textContent = '↶'; textUndo.title = t('실행 취소 (Ctrl+Z)'); textUndo.setAttribute('aria-label', textUndo.title); textUndo.onclick = () => void history();
textRedo.textContent = '↷'; textRedo.title = t('다시 실행 (Ctrl+Y)'); textRedo.setAttribute('aria-label', textRedo.title); textRedo.onclick = () => void history(true);
textTools.append(languageSelect, indentSelect, textUndo, textRedo, wrapButton, lineButton); document.querySelector('.format-bar')!.prepend(textTools);
const textStatus = document.createElement('span'); textStatus.id = 'text-status'; textStatus.hidden = true; $('stats').after(textStatus);
function configureDocument() {
  const filename = $('document-name').textContent ?? '';
  source.dispatch({ effects: [languageConfig.reconfigure(languageExtension(textLanguage, filename)), wrapConfig.reconfigure(wrap ? EditorView.lineWrapping : []), indentConfig.reconfigure(indentUnit.of(indentation))] });
  updateDocumentControls();
}
function updateDocumentControls() {
  document.documentElement.dataset.documentKind = kind;
  if (!bridge) $('editor-file-icon').replaceChildren(fileIcon($('document-name').textContent ?? '', kind));
  textTools.hidden = kind !== 'text' || htmlView === 'preview'; textStatus.hidden = textTools.hidden;
  document.querySelector<HTMLElement>('.format-tools')!.hidden = kind === 'text';
  document.querySelector<HTMLElement>('.mode-switch')!.hidden = kind === 'text' && !htmlView;
  $('html-tools').hidden = !htmlView || htmlView === 'source';
  $('html-open').hidden = !nativeHtml;
  $('html-preview-mode').hidden = $('html-split-mode').hidden = !htmlView;
  $('rendered-mode').hidden = !!htmlView;
  $('html-preview-mode').setAttribute('aria-selected', String(htmlView === 'preview'));
  $('html-split-mode').setAttribute('aria-selected', String(htmlView === 'split'));
  $('rendered-editor').hidden = mode !== 'rendered'; $('source-editor').hidden = mode !== 'source' || htmlView === 'preview';
  $('rendered-mode').setAttribute('aria-selected', String(mode === 'rendered')); $('source-mode').setAttribute('aria-selected', String((htmlView ?? mode) === 'source'));
  if (htmlView) document.documentElement.dataset.htmlView = htmlView;
  else delete document.documentElement.dataset.htmlView;
  languageSelect.value = textLanguage; indentSelect.value = indentation; wrapButton.setAttribute('aria-pressed', String(wrap));
  source.contentDOM.setAttribute('aria-label', t(kind === 'text' ? 'Text 편집' : 'Markdown 원문'));
  const footerType = document.querySelector<HTMLElement>('#app > footer .footer-separator + span');
  if (footerType) footerType.textContent = htmlView ? 'HTML' : kind === 'text' ? 'Text' : 'Markdown';
  updateTextStatus();
}
function updateTextStatus() {
  if (kind !== 'text') return;
  const pos = source.state.selection.main.head, line = source.state.doc.lineAt(pos);
  const endings = new Set(model.endings);
  const eol = endings.size > 1 ? 'Mixed' : (model.endings[0] ?? fileNewline) === '\r\n' ? 'CRLF' : (model.endings[0] ?? fileNewline) === '\r' ? 'CR' : 'LF';
  textStatus.textContent = `Ln ${line.number}, Col ${pos - line.from + 1} · ${eol}`;
  document.querySelector<HTMLElement>('#app > footer .encoding')!.textContent = fileBom ? 'UTF-8 BOM' : 'UTF-8';
}
languageSelect.onchange = () => { textLanguage = languageSelect.value as TextLanguage; languageOverride = true; configureDocument(); publish(); };
wrapButton.onclick = () => { wrap = !wrap; configureDocument(); publish(); };
indentSelect.onchange = () => { indentation = indentSelect.value; configureDocument(); publish(); };
lineButton.onclick = () => {
  const dialog = document.createElement('dialog'); const form = document.createElement('form'); form.method = 'dialog';
  const label = document.createElement('label'); label.textContent = t('줄 번호'); const input = document.createElement('input'); input.type = 'number'; input.min = '1'; input.max = String(source.state.doc.lines); input.value = String(source.state.doc.lineAt(source.state.selection.main.head).number); input.required = true; label.append(input);
  const button = document.createElement('button'); button.textContent = t('이동'); button.className = 'primary'; form.append(label, button); dialog.append(form); document.body.append(dialog);
  form.onsubmit = () => { const line = source.state.doc.line(Number(input.value)); source.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) }); };
  dialog.onclose = () => { dialog.remove(); source.focus(); }; dialog.showModal(); input.select();
};

function schedulePublish() {
  clearTimeout(updateTimer);
  updateEditIndicators();
  updateTimer = setTimeout(publish, 140);
}
function updateEditIndicators() {
  $('dirty-dot').classList.toggle('visible', !!renderedBatch || model.dirty);
  ($('undo') as HTMLButtonElement).disabled = !renderedBatch && !model.canUndo;
  ($('redo') as HTMLButtonElement).disabled = !!renderedBatch || !model.canRedo;
  textUndo.disabled = !model.canUndo; textRedo.disabled = !model.canRedo;
}
function updateChrome() {
  updateEditIndicators();
  $('stats').textContent = tr`${model.text.length.toLocaleString()}자 · ${model.text.split('\n').length.toLocaleString()}줄`;
  if (kind === 'markdown') formatToolbar?.update();
  updateTextStatus(); updateCommandButtons();
}
function publish() {
  if (renderedBatch) {
    if (composing) return;
    flushRendered();
  }
  clearTimeout(updateTimer);
  ({ headings } = analysis());
  updateChrome();
  if (htmlView && htmlView !== 'source') htmlPreview.show(model.text, documentId);
  send({ type: 'changed', ...snapshot(), mode, cursor: model.cursor, headings });
  selectHeading(model.cursor);
}
function selectHeading(position: number) {
  const current = headings.findLast(h => h.from <= position);
  $('breadcrumb').textContent = current?.label ?? t('문서');
  if (lastHeadingId !== (current?.id ?? null)) {
    lastHeadingId = current?.id ?? null; send({ type: 'cursor', headingId: lastHeadingId });
  }
}
function renderedCursor() {
  const view = editor.action(ctx => ctx.get(editorViewCtx));
  let index = -1;
  view.state.doc.forEach((node, offset) => { if (node.type.name === 'heading' && offset <= view.state.selection.from) index++; });
  return headings[index]?.from ?? 0;
}
function flushRendered() {
  if (!editor || syncing || mode !== 'rendered' || composing) return;
  const doc = editor.action(ctx => ctx.get(editorViewCtx).state.doc);
  const batch = renderedBatch;
  renderedBatch = undefined;
  if (baseline?.eq(doc)) return;
  const text = editor.action(getMarkdown());
  model.change(text, 'rendered', renderedCursor(), batch?.first, undefined, batch?.last); baseline = doc; schedulePublish();
}
function refreshRendered() {
  if (kind !== 'markdown') return;
  syncing = true;
  try {
    editor.action(replaceAll(model.text));
    baseline = editor.action(ctx => ctx.get(editorViewCtx).state.doc);
  } finally { syncing = false; }
  $('notice').hidden = true;
  formatToolbar?.update(); updateCommandButtons();
}
function refreshSource() {
  syncing = true;
  source.dispatch({ changes: { from: 0, to: source.state.doc.length, insert: model.text }, selection: { anchor: Math.min(model.cursor, model.text.length) } });
  syncing = false;
  updateCommandButtons();
}
async function settleComposition() {
  if (!composing) return;
  (document.activeElement as HTMLElement | null)?.blur();
  await new Promise<void>(resolve => {
    if (!composing) return resolve();
    document.addEventListener('compositionend', () => setTimeout(resolve, 0), { once: true });
  });
}
async function switchHtmlView(next: HtmlView) {
  if (!htmlView || htmlView === next) return;
  await settleComposition();
  model.breakGroup();
  if (next === 'preview') closeSearchPanel(source);
  htmlView = next;
  updateDocumentControls();
  if (next === 'source') htmlPreview.clear(htmlPreview.scroll);
  else htmlPreview.show(model.text, documentId);
  if (next === 'preview') $('html-preview-mode').focus();
  else { source.requestMeasure(); source.focus(); }
}
async function switchMode(next: typeof mode) {
  if (htmlView) return switchHtmlView(htmlView === 'preview' || next === 'source' ? 'source' : 'preview');
  if (kind !== 'markdown' || mode === next) return;
  if (mode === 'source') closeSearchPanel(source);
  renderedSearch?.close(false);
  formatToolbar?.close();
  await settleComposition(); flushRendered(); model.breakGroup();
  dismissDiagramViewer();
  if (mode === 'rendered') model.cursor = renderedCursor();
  mode = next;
  $('rendered-editor').hidden = mode !== 'rendered'; $('source-editor').hidden = mode !== 'source';
  $('rendered-mode').setAttribute('aria-selected', String(mode === 'rendered'));
  $('source-mode').setAttribute('aria-selected', String(mode === 'source'));
  $('mode-hint').textContent = mode === 'source' ? t('Markdown 문법으로 정교하게') : t('문서 위에서 바로 편집하세요');
  if (mode === 'source') { refreshSource(); source.focus(); source.dispatch({ effects: EditorView.scrollIntoView(model.cursor, { y: 'center' }) }); $('notice').hidden = true; }
  else { refreshRendered(); focusRenderedAt(model.cursor); }
  formatToolbar?.update();
  publish();
}
async function editDiagram(pos: number) {
  await settleComposition(); flushRendered();
  const view = editor.action(ctx => ctx.get(editorViewCtx));
  let ordinal = -1, targetIndex = -1;
  view.state.doc.descendants((node, offset) => {
    if (node.type.name === 'code_block') { ordinal++; if (offset === pos) targetIndex = ordinal; }
  });
  const block = codeBlocks(model.text)[targetIndex];
  const target = view.state.doc.nodeAt(pos);
  const from = block && block.value === target?.textContent ? block.bodyFrom : undefined;
  await switchMode('source');
  if (from === undefined) { toast(t('블록 위치를 찾지 못했습니다. 원문에서 확인해주세요.')); return; }
  model.cursor = from;
  source.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: 'center' }) }); source.focus();
}
function focusRenderedAt(from: number) {
  const index = headings.findLastIndex(h => h.from <= from);
  editor.action(ctx => {
    const view = ctx.get(editorViewCtx); let count = -1; let target = 0;
    view.state.doc.forEach((node, pos) => { if (node.type.name === 'heading' && ++count === index) target = pos + 1; });
    // ProseMirror only scrolls DOM selections inside the editor. Outline clicks
    // move focus away, so restore it before dispatching the scroll request.
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(Math.min(target, view.state.doc.content.size)))).scrollIntoView());
  });
}
function jumpToFragment(fragment: string) {
  let anchor: string;
  try { anchor = decodeURIComponent(fragment); } catch { return; }
  editor.action(ctx => {
    const view = ctx.get(editorViewCtx);
    const slugger = new GithubSlugger();
    let target: number | undefined;
    view.state.doc.descendants((node, pos) => {
      if (target !== undefined) return false;
      if (node.type.name === 'heading') {
        if (slugger.slug(node.textContent) === anchor) target = pos + 1;
        return false;
      }
      return !node.isTextblock;
    });
    if (target === undefined) return;
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, target)).scrollIntoView());
  });
}
async function jump(id: string) {
  await settleComposition(); flushRendered();
  const h = headings.find(h => h.id === id); if (!h) return;
  model.cursor = h.from;
  if (mode === 'source') { source.dispatch({ selection: { anchor: h.from }, effects: EditorView.scrollIntoView(h.from, { y: 'start', yMargin: 32 }) }); source.focus(); }
  else focusRenderedAt(h.from);
  selectHeading(h.from);
}
async function history(redo = false) {
  if (htmlView === 'preview') return;
  formatToolbar?.close();
  await settleComposition(); flushRendered();
  if (!(redo ? model.redo() : model.undo())) return;
  publish();
  if (mode === 'source') { refreshSource(); source.focus(); }
  else { refreshRendered(); focusRenderedAt(model.cursor); }
}
function insertSource(before: string, after = '') {
  const range = source.state.selection.main; const text = source.state.sliceDoc(range.from, range.to) || t('텍스트');
  source.dispatch({ changes: { from: range.from, to: range.to, insert: before + text + after }, selection: { anchor: range.from + before.length, head: range.from + before.length + text.length } }); source.focus();
}
async function command(name: string) {
  if (kind !== 'markdown') return;
  await settleComposition();
  if (name === 'image') {
    const requestId = await beginImageRequest();
    if (requestId) send({ type: 'command', name: 'image', requestId });
    return;
  }
  if (name === 'code') { await toggleCode(); return; }
  if (name === 'task') { await toggleTasks(); return; }
  if (mode === 'source') {
    const pairs: Record<string, [string, string]> = { bold: ['**','**'], italic: ['*','*'], strike: ['~~','~~'], bullet: ['- ', ''], quote: ['> ', ''] };
    if (pairs[name]) { insertSource(...pairs[name]); return; }
  }
  if (name === 'link') { ($('link-dialog') as HTMLDialogElement).showModal(); return; }
  editor.action(ctx => ctx.get(editorViewCtx).focus());
  switch (name) {
    case 'bold': editor.action(callCommand(toggleStrongCommand.key)); break;
    case 'italic': editor.action(callCommand(toggleEmphasisCommand.key)); break;
    case 'strike': editor.action(callCommand(toggleStrikethroughCommand.key)); break;
    case 'bullet': editor.action(callCommand(wrapInBulletListCommand.key)); break;
    case 'quote': editor.action(callCommand(wrapInBlockquoteCommand.key)); break;
  }
  flushRendered();
}
function toast(message: string) { $('toast').textContent = message; $('toast').hidden = false; setTimeout(() => $('toast').hidden = true, 3200); }

const inlineMarks = [
  ['bold', 'strong', 'strong'],
  ['italic', 'emphasis', 'emphasis'],
  ['strike', 'strike_through', 'delete'],
] as const;

function updateInlineButtons() {
  const active = new Set<string>();
  if (mode === 'source') {
    const { from, to } = source.state.selection.main;
    const visit = (node: import('mdast').Nodes) => {
      const start = node.position?.start.offset, end = node.position?.end.offset;
      if (start == null || end == null || (from === to ? start >= from || from >= end : start >= to || end <= from)) return;
      active.add(node.type);
      if ('children' in node) node.children.forEach(visit);
    };
    blocksInRange(model.text, from, to).forEach(visit);
  } else {
    const { selection, storedMarks, doc } = editor.action(ctx => ctx.get(editorViewCtx).state);
    if (selection.empty) {
      for (const mark of storedMarks ?? selection.$from.marks()) active.add(mark.type.name);
    } else {
      for (const range of selection.ranges) {
        doc.nodesBetween(range.$from.pos, range.$to.pos, node => {
          for (const mark of node.marks) active.add(mark.type.name);
        });
      }
    }
  }
  for (const [action, rendered, sourceMark] of inlineMarks) {
    document.querySelector(`[data-command="${action}"]`)!.setAttribute('aria-pressed', String(active.has(mode === 'source' ? sourceMark : rendered)));
  }
}

function updateCommandButtons() {
  if (!editor || kind !== 'markdown') return;
  updateInlineButtons();
  const range = source.state.selection.main;
  const active = mode === 'source' ? sourceCodeBlocks(model.text, range.from, range.to).length > 0 : editor.action(ctx => selectedCodeBlocks(ctx.get(editorViewCtx).state).length > 0);
  const button = document.querySelector<HTMLButtonElement>('[data-command="code"]')!;
  button.setAttribute('aria-pressed', String(active));
  button.title = active ? t('코드 블록 해제 (Ctrl+Alt+C)') : t('코드 블록 (Ctrl+Alt+C)');
  button.setAttribute('aria-label', button.title);
  const taskStatus = mode === 'source' ? sourceTaskStatus(model.text, range.from, range.to) : editor.action(ctx => renderedTaskStatus(ctx.get(editorViewCtx).state));
  const taskButton = document.querySelector<HTMLButtonElement>('[data-command="task"]')!;
  taskButton.disabled = !taskStatus.enabled;
  taskButton.setAttribute('aria-pressed', String(taskStatus.active));
  taskButton.title = taskStatus.reason || (taskStatus.active ? t('체크리스트 해제') : t('체크리스트'));
}
async function toggleTasks() {
  await prepareFormat(); model.breakGroup();
  if (mode === 'source') {
    const range = source.state.selection.main;
    const changes = sourceTaskChanges(model.text, range.from, range.to);
    if (changes.length) {
      const changeSet = source.state.changes(changes);
      source.dispatch({ changes: changeSet, selection: { anchor: changeSet.mapPos(range.from, 1), head: changeSet.mapPos(range.to, 1) } });
    }
  } else editor.action(ctx => {
    const view = ctx.get(editorViewCtx); syncRenderedTextSelection(view);
    toggleTaskList(view.state, view.dispatch, view);
  });
  flushRendered(); model.breakGroup(); publish(); focusFormat();
}
async function toggleCode() {
  await prepareFormat(); model.breakGroup();
  if (mode === 'source') {
    const range = source.state.selection.main;
    const changes = sourceCodeRemoval(model.text, range.from, range.to);
    if (changes.length) {
      const changeSet = source.state.changes(changes);
      source.dispatch({ changes: changeSet, selection: { anchor: changeSet.mapPos(range.from, 1), head: changeSet.mapPos(range.to, 1) } });
    } else {
      const selected = source.state.sliceDoc(range.from, range.to);
      const fence = '`'.repeat(Math.max(3, ...Array.from(selected.matchAll(/`+/g), m => m[0].length + 1)));
      insertSource('\n' + fence + '\n', '\n' + fence + '\n');
    }
  } else editor.action(ctx => {
    const view = ctx.get(editorViewCtx);
    if (!removeCodeBlocks(view.state, view.dispatch)) editor.action(callCommand(createCodeBlockCommand.key));
  });
  flushRendered(); model.breakGroup(); publish(); updateCommandButtons(); focusFormat();
}

async function prepareFormat() {
  await settleComposition();
  if (mode === 'rendered') editor.action(ctx => syncRenderedTextSelection(ctx.get(editorViewCtx)));
  flushRendered();
}
function syncRenderedTextSelection(view: ProseEditorView) {
  const selection = window.getSelection();
  if ((view.state.selection instanceof TextSelection || view.state.selection instanceof AllSelection) && selection?.anchorNode && selection.focusNode &&
      view.dom.contains(selection.anchorNode) && view.dom.contains(selection.focusNode)) {
    const anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset);
    const head = view.posAtDOM(selection.focusNode, selection.focusOffset);
    const next = TextSelection.between(view.state.doc.resolve(anchor), view.state.doc.resolve(head));
    if (!next.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(next));
  }
}
async function beginImageRequest() {
  if (kind !== 'markdown') return undefined;
  if (!bridge) { toast(t('이미지 파일 삽입은 Windows 앱에서 사용할 수 있습니다')); return; }
  if (pendingImage) { toast(t('이미지 삽입이 끝난 뒤 다시 시도하세요.')); return; }
  await prepareFormat();
  if (mode === 'rendered') editor.action(ctx => syncRenderedTextSelection(ctx.get(editorViewCtx)));
  const state = editor.action(ctx => ctx.get(editorViewCtx).state);
  if (mode === 'rendered' && (state.selection instanceof CellSelection || !state.selection.$from.parent.inlineContent || state.selection.$from.parent.type.spec.code)) {
    toast(t('이미지를 넣을 본문이나 표 셀 안에 커서를 놓으세요.')); return;
  }
  const requestId = crypto.randomUUID();
  pendingImage = { requestId, target: captureFormat() };
  return requestId;
}
function captureFormat(): FormatTarget {
  const range = source.state.selection.main;
  if (mode === 'source') return { documentId, mode, text: model.text, from: range.from, to: range.to };
  const state = editor.action(ctx => ctx.get(editorViewCtx).state);
  return { documentId, mode, text: model.text, from: state.selection.from, to: state.selection.to, doc: state.doc, selection: state.selection };
}
function restoreFormat(target: FormatTarget) {
  if (target.documentId !== documentId || target.mode !== mode || (mode === 'source' ? model.text !== target.text : editor.action(ctx => ctx.get(editorViewCtx).state.doc) !== target.doc)) {
    toast(t('문서가 변경되었습니다. 편집할 위치를 다시 선택하세요.')); return false;
  }
  if (mode === 'source') source.dispatch({ selection: { anchor: target.from, head: target.to } });
  else editor.action(ctx => { const view = ctx.get(editorViewCtx); view.dispatch(view.state.tr.setSelection(target.selection!)); });
  return true;
}
function focusFormat() { if (mode === 'source') source.focus(); else editor.action(ctx => ctx.get(editorViewCtx).focus()); }
function formatStatus() {
  const state = editor.action(ctx => ctx.get(editorViewCtx).state);
  const range = source.state.selection.main;
  const heading = mode === 'source' ? sourceHeadingStatus(model.text, range.from, range.to) : renderedHeadingStatus(state);
  const color = mode === 'source' ? sourceColorStatus(model.text, range.from, range.to) : renderedColorStatus(state);
  return { heading, color, table: mode === 'rendered' && tableContext(state) ? state : null,
    canInsert: mode === 'source' ? sourceTableInsertionAllowed(model.text, range.from, range.to) : heading.enabled && state.selection.$from.depth >= 1 && state.selection.$from.node(-1).canReplaceWith(state.selection.$from.index(-1), state.selection.$from.indexAfter(-1), state.schema.nodes.table) };
}
async function applyColor(color: string | null, target: FormatTarget) {
  if (kind !== 'markdown') return;
  await prepareFormat();
  if (!restoreFormat(target)) return;
  model.breakGroup();
  if (mode === 'source') {
    const range = source.state.selection.main;
    const changes = sourceColorChanges(model.text, range.from, range.to, color);
    if (changes.length) {
      const changeSet = source.state.changes(changes);
      source.dispatch({ changes: changeSet, selection: { anchor: changeSet.mapPos(range.from, -1), head: changeSet.mapPos(range.to, 1) } });
    }
  } else editor.action(ctx => { const view = ctx.get(editorViewCtx); setTextColor(color)(view.state, view.dispatch, view); });
  flushRendered(); model.breakGroup(); publish(); focusFormat();
}
async function exportWithoutColor() {
  if (kind !== 'markdown') return;
  await prepareFormat();
  const text = stripTextColors(model.text) === model.text ? model.text : editor.action(ctx => {
    // Serialize a detached document so literal Markdown punctuation remains escaped
    // after removing the HTML boundaries. Never dispatch or alter editor history.
    const doc = ctx.get(parserCtx)(model.text);
    if (!doc) throw new Error(t('Markdown을 변환하지 못했습니다.'));
    const tr = ProseState.create({ doc }).tr.removeMark(0, doc.content.size, doc.type.schema.marks.folio_text_color);
    return ctx.get(serializerCtx)(tr.doc);
  });
  if (bridge) { send({ type: 'exportMarkdown', text, destinations: imageDestinations(text), images: analysis().images }); return; }
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = ($('document-name').textContent ?? 'document.md').replace(/\.(md|markdown)$/i, '') + '.plain.md';
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function applyHeading(level: number, target?: FormatTarget) {
  if (kind !== 'markdown') return;
  await prepareFormat();
  if (target && !restoreFormat(target)) return;
  model.breakGroup();
  if (mode === 'source') {
    const range = source.state.selection.main;
    const changes = sourceHeadingChanges(model.text, range.from, range.to, level);
    if (changes.length) {
      const changeSet = source.state.changes(changes);
      source.dispatch({ changes: changeSet, selection: { anchor: changeSet.mapPos(range.from, 1), head: changeSet.mapPos(range.to, 1) } });
    }
  } else editor.action(ctx => { const view = ctx.get(editorViewCtx); setHeading(level)(view.state, view.dispatch, view); });
  flushRendered(); model.breakGroup(); publish(); focusFormat();
}
async function applyTable(action: TableAction | Command, target?: FormatTarget) {
  await prepareFormat();
  if (mode !== 'rendered' || (target && !restoreFormat(target))) return;
  model.breakGroup();
  editor.action(ctx => { const view = ctx.get(editorViewCtx); (typeof action === 'string' ? tableCommand(action) : action)(view.state, view.dispatch, view); });
  flushRendered(); model.breakGroup(); publish(); focusFormat();
}
async function copyTable(target: FormatTarget) {
  await prepareFormat();
  if (mode !== 'rendered' || !restoreFormat(target)) return;
  const data = editor.action(ctx => serializeTableSelection(ctx.get(editorViewCtx).state));
  focusFormat();
  if (!data) return;
  if (data.text.length + data.html.length > 10_000_000) { toast(t('복사할 표의 크기는 최대 10MB입니다. 범위를 줄여주세요.')); return; }
  if (bridge) { send({ type: 'copyTable', ...data }); return; }
  try {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([data.text], { type: 'text/plain' }),
      'text/html': new Blob([data.html], { type: 'text/html' }),
    })]);
    toast(t('선택한 셀을 복사했습니다'));
  } catch { toast(t('클립보드를 사용할 수 없습니다. 잠시 후 다시 복사하세요.')); }
}
async function insertSizedTable(rows: number, cols: number, target: FormatTarget) {
  await prepareFormat();
  if (!validTableSize(rows, cols) || !restoreFormat(target) || !formatStatus().canInsert) return;
  model.breakGroup();
  if (mode === 'source') {
    const { from, to } = source.state.selection.main;
    const before = from && !model.text.slice(0, from).endsWith('\n\n') ? (model.text[from - 1] === '\n' ? '\n' : '\n\n') : '';
    const after = model.text.slice(to).startsWith('\n\n') ? '' : model.text[to] === '\n' ? '\n' : '\n\n';
    source.dispatch({ changes: { from, to, insert: before + emptyTableMarkdown(rows, cols) + after }, selection: { anchor: from + before.length + 2 } });
  } else editor.action(callCommand(insertTableCommand.key, { row: rows, col: cols }));
  flushRendered(); model.breakGroup(); publish(); focusFormat();
}

const syncPlugin = $prose(() => new Plugin({
  props: {
    handleDOMEvents: {
      keyup(view, event) {
        // A toolbar click can follow a caret move before the browser emits selectionchange.
        if (!event.isComposing && !composing && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
          syncRenderedTextSelection(view);
        }
        return false;
      },
    },
    handleKeyDown(view, event) {
      if (!event.isComposing && !composing && event.key === 'F10' && event.shiftKey) {
        // A click's selectionchange can arrive after the key event. Read the caret
        // before menu focus leaves the editor, preserving explicit cell ranges.
        syncRenderedTextSelection(view);
        if (tableContext(view.state)) { event.preventDefault(); void formatToolbar?.open('context'); return true; }
      }
      return false;
    },
    nodeViews: {
    code_block(node, view, getPos) { return codeBlockView(node, view, getPos, editDiagram); },
    image: (node, view, getPos) => imageNodeView(node, view, getPos, () => documentId, change => {
      flushRendered(); model.breakGroup(); change(); flushRendered(); model.breakGroup();
    }),
    list_item(node, view, getPos) {
    const li = document.createElement('li');
    if (node.attrs.checked == null) return { dom: li, contentDOM: li };
    li.dataset.itemType = 'task'; li.dataset.checked = String(node.attrs.checked);
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = node.attrs.checked;
    checkbox.contentEditable = 'false'; checkbox.setAttribute('aria-label', t('할 일 완료'));
    const body = document.createElement('div'); li.append(checkbox, body);
    checkbox.addEventListener('change', () => {
      const pos = getPos(); if (pos === undefined) return;
      const current = view.state.doc.nodeAt(pos); if (!current) return;
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, checked: checkbox.checked }));
    });
    return { dom: li, contentDOM: body,
      update(next) { if (next.type !== node.type || next.attrs.checked == null) return false; node = next; checkbox.checked = next.attrs.checked; li.dataset.checked = String(next.attrs.checked); return true; },
      stopEvent(event) { return event.target === checkbox; },
      ignoreMutation(mutation) { return mutation.type !== 'selection' && (mutation.target === checkbox || mutation.target === li); },
    };
  } } },
  view: () => ({ update(view, previous) {
    if (syncing || kind !== 'markdown') return;
    const wasDragging = !!columnResizingPluginKey.getState(previous)?.dragging;
    const isDragging = !!columnResizingPluginKey.getState(view.state)?.dragging;
    if (isDragging && !wasDragging) { flushRendered(); model.breakGroup(); }
    if (wasDragging && !isDragging) { flushRendered(); model.breakGroup(); }
    if (mode === 'rendered' && !view.state.doc.eq(previous.doc)) {
      const now = Date.now();
      renderedBatch = { first: renderedBatch?.first ?? now, last: now };
      schedulePublish();
    }
    if (!view.state.selection.eq(previous.selection)) { model.cursor = renderedCursor(); selectHeading(model.cursor); }
    formatToolbar?.update(); updateCommandButtons();
  } }),
}));

async function receive(packet: HostPacket) {
  switch (packet.type) {
    case 'exportWord': {
      if (!bridge) break;
      const id = packet.documentId, requestId = packet.requestId;
      const abort = (error: unknown) => bridge.postMessage({ type: 'wordExport', op: 'abort', documentId: id, requestId,
        message: error instanceof Error ? error.message : t('Word 문서 전송 오류') });
      await settleComposition();
      if (kind !== 'markdown' || documentId !== id) { abort(t('문서가 변경되었습니다.')); break; }
      flushRendered();
      const text = model.text;
      toast(t('Word 문서를 내보내는 중입니다.'));
      void import('./word-transfer').then(m => m.writeWord(bridge, requestId, id, text)).catch(abort);
      break;
    }
    case 'load': {
      dismissImageEditor();
      closeSearchPanel(source);
      pendingImage = null; renderedSearch?.close(false, true); formatToolbar?.close();
      await settleComposition(); flushRendered(); clearTimeout(updateTimer); model.breakGroup();
      if (packet.session && kind !== 'image') sessions.set(documentId, { model, mode, kind, htmlView, htmlScroll: htmlPreview.scroll, language: textLanguage, override: languageOverride, wrap, indentation, source: source.state,
        rendered: kind === 'markdown' ? editor.action(ctx => ctx.get(editorViewCtx).state.selection.toJSON()) : null,
        scroll: $('editor-scroll').scrollTop, sourceTop: source.scrollDOM.scrollTop, sourceLeft: source.scrollDOM.scrollLeft });
      dismissDiagramViewer(); refreshDiagrams(true);
      const previous = packet.resume ? sessions.get(packet.documentId) : undefined;
      htmlPreview.clear(previous?.htmlScroll); htmlView = undefined; delete document.documentElement.dataset.htmlView;
      documentId = packet.documentId; cachedRevision = -1;
      if (packet.kind === 'image') {
        kind = 'image'; mode = 'source'; model = new DocumentModel(); textLanguage = 'plain';
        document.documentElement.dataset.documentKind = kind;
        $('notice').hidden = true; $('document-name').textContent = packet.name;
        if (!bridge) $('editor-file-icon').replaceChildren(fileIcon(packet.name, kind));
        imagePreview.show(documentId, packet.name, packet.previewUrl);
        send({ type: 'loaded' }); break;
      }
      imagePreview.hide();
      kind = previous?.kind ?? packet.kind ?? (packet.session || !bridge ? documentKind(packet.name) : 'markdown');
      if (kind === 'text' && detectLanguage(packet.name) === 'html') htmlView = previous?.htmlView ?? 'preview';
      languageOverride = previous?.override ?? !!packet.languageOverride;
      textLanguage = previous?.language ?? (languageOverride && languages.includes(packet.language) ? packet.language : detectLanguage(packet.name));
      wrap = previous?.wrap ?? packet.wrap ?? kind === 'markdown'; indentation = previous?.indentation ?? packet.indentation ?? '    ';
      fileBom = !!packet.bom; fileNewline = packet.newline ?? '\n';
      mode = previous?.mode ?? (kind === 'text' ? 'source' : packet.mode ?? 'rendered');
      model = previous?.model ?? new DocumentModel(); model.preserveEndings = kind === 'text';
      if (!previous) { model.load(packet.text, packet.dirty); model.cursor = Math.min(packet.cursor ?? 0, model.text.length); }
      $('document-name').textContent = packet.name;
      syncing = true;
      try { source.setState(previous?.source ?? createSourceState(packet.name)); }
      finally { syncing = false; }
      updateDocumentControls();
      refreshRendered();
      if (previous?.rendered && kind === 'markdown') editor.action(ctx => {
        const view = ctx.get(editorViewCtx);
        try { view.dispatch(view.state.tr.setSelection(Selection.fromJSON(view.state.doc, previous.rendered))); } catch { /* changed schema: retain document */ }
      });
      lastHeadingId = null; publish();
      $('editor-scroll').scrollTop = previous?.scroll ?? 0;
      source.scrollDOM.scrollTop = previous?.sourceTop ?? 0; source.scrollDOM.scrollLeft = previous?.sourceLeft ?? 0;
      if (htmlView === 'preview') $('html-preview-mode').focus();
      else if (mode === 'source') source.focus();
      send({ type: 'loaded' }); break;
    }
    case 'goToLine': {
      if (packet.documentId !== documentId || kind === 'image' || !Number.isSafeInteger(packet.line) || packet.line < 1) break;
      await switchMode('source');
      const { from } = source.state.doc.line(Math.min(packet.line, source.state.doc.lines));
      source.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: 'center' }) });
      source.focus();
      break;
    }
    case 'reloadFile': {
      if (packet.documentId !== documentId) return;
      await settleComposition(); flushRendered();
      if (model.revision !== packet.expectedRevision) {
        send({ type: 'reloadResult', requestId: packet.requestId, applied: false });
        toast(t('편집 내용이 변경되었습니다. 다시 읽기를 다시 선택하세요.'));
        break;
      }
      const line = source.state.doc.lineAt(source.state.selection.main.head);
      const column = source.state.selection.main.head - line.from;
      const renderedHead = mode === 'rendered' ? editor.action(ctx => ctx.get(editorViewCtx).state.selection.head) : 0;
      const top = source.scrollDOM.scrollTop, left = source.scrollDOM.scrollLeft, renderedTop = $('editor-scroll').scrollTop;
      clearTimeout(updateTimer); renderedSearch?.close(false, true); formatToolbar?.close();
      pendingImage = null; dismissImageEditor(); dismissDiagramViewer(); refreshDiagrams(true);
      model.load(packet.text); fileBom = packet.bom; fileNewline = packet.newline;
      refreshSource(); refreshRendered();
      if (mode === 'source') {
        const target = source.state.doc.line(Math.min(line.number, source.state.doc.lines));
        source.dispatch({ selection: { anchor: Math.min(target.from + column, target.to) } });
        if (htmlView !== 'preview') source.focus();
        source.scrollDOM.scrollTo(left, top);
      } else {
        editor.action(ctx => {
          const view = ctx.get(editorViewCtx);
          const pos = view.state.doc.resolve(Math.min(renderedHead, view.state.doc.content.size));
          view.dispatch(view.state.tr.setSelection(Selection.near(pos)));
          view.focus();
        });
        $('editor-scroll').scrollTop = renderedTop;
      }
      if (htmlView && htmlView !== 'source') htmlPreview.show(model.text, documentId, true);
      publish();
      send({ type: 'reloadResult', requestId: packet.requestId, applied: true });
      break;
    }
    case 'discardSession': sessions.delete(packet.id); imagePreview.discard(packet.id); break;
    case 'saved':
      if (packet.documentId !== documentId) return;
      if (packet.converted) {
        await settleComposition(); flushRendered();
        if (model.revision === packet.revision) {
          model.breakGroup(); model.change(packet.text, 'image-storage'); model.breakGroup();
          refreshSource(); refreshRendered();
        }
      }
      model.markSaved(packet.text); $('document-name').textContent = packet.name;
      if (packet.kind && kind !== packet.kind) { await settleComposition(); flushRendered(); kind = packet.kind; model.preserveEndings = kind === 'text'; if (kind === 'text') { mode = 'source'; model.endings = (packet.fileText ?? packet.text).match(/\r\n|\r|\n/g) ?? []; model.newline = packet.newline ?? '\n'; model.revision++;  } model.markSaved(kind === 'text' ? packet.fileText ?? packet.text : packet.text); }
      if (!languageOverride) textLanguage = detectLanguage(packet.name);
      htmlView = kind === 'text' && detectLanguage(packet.name) === 'html' ? htmlView ?? 'preview' : undefined;
      if (!htmlView) htmlPreview.clear();
      else if (htmlView !== 'source') htmlPreview.show(model.text, documentId, true);
      configureDocument(); publish(); toast(t('문서를 저장했습니다')); break;
    case 'snapshot':
      await settleComposition(); flushRendered(); publish();
      send({ type: 'snapshot', requestId: packet.requestId, ...snapshot(), mode, cursor: model.cursor,
        saveFolder: packet.forSave ? getSaveFolder?.() : undefined,
        destinations: packet.forSave && kind === 'markdown' ? imageDestinations(model.text, packet.embedImages === true) : undefined });
      break;
    case 'jump': await jump(packet.id); break;
    case 'theme': document.documentElement.dataset.theme = packet.value; refreshDiagrams(); break;
    case 'configuration': {
      const ratio = typeof packet.bodyLineHeight === 'number' && Number.isFinite(packet.bodyLineHeight) ? Math.max(1, Math.min(3, packet.bodyLineHeight)) : 1.95;
      document.documentElement.style.setProperty('--body-line-height', String(ratio));
      document.documentElement.dataset.documentAlignment = packet.documentAlignment === 'left' ? 'left' : 'center';
      applyFontFamily(packet.fontFamily);
      break;
    }
    case 'toggleMode': await switchMode(mode === 'rendered' ? 'source' : 'rendered'); break;
    case 'undo': await history(); break;
    case 'redo': await history(true); break;
    case 'find':
      if (kind === 'image') break;
      if (htmlView === 'preview') await switchHtmlView('split');
      formatToolbar?.close();
      await settleComposition(); flushRendered();
      if (mode === 'source') openSourceSearch(source, packet.replace === true); else renderedSearch?.open();
      break;
    case 'toast': toast(packet.message); break;
    case 'requestImage': await command('image'); break;
    case 'insertImages': {
      if (!pendingImage || packet.requestId !== pendingImage.requestId || packet.documentId !== documentId) return;
      const target = pendingImage.target; pendingImage = null;
      if (packet.error) { toast(packet.error); break; }
      const paths = packet.paths as unknown;
      if (!Array.isArray(paths) || !paths.length || paths.length > 16 || !paths.every(path => typeof path === 'string' && (/^assets\/[a-zA-Z0-9_-]+\.(png|jpe?g|gif|webp|bmp)$/.test(path) || /^data:image\/(?:png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/.test(path)))) break;
      await prepareFormat();
      if (!restoreFormat(target)) break;
      model.breakGroup();
      if (mode === 'source') {
        const range = source.state.selection.main;
        const text = paths.map(path => tr`![이미지](${path})`).join('\n');
        source.dispatch({ changes: { from: range.from, to: range.to, insert: text }, selection: { anchor: range.from + text.length } });
      } else editor.action(ctx => {
        const view = ctx.get(editorViewCtx);
        const images = paths.map(src => view.state.schema.nodes.image.create({ src, alt: t('이미지') }));
        view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.fromArray(images), 0, 0)).scrollIntoView());
      });
      flushRendered(); model.breakGroup(); publish(); focusFormat();
      break;
    }
    case 'renameHeading': {
      await settleComposition(); flushRendered(); publish();
      const h = headings.find(h => h.id === packet.id); if (!h) return;
      const title = String(packet.title).replace(/[\r\n]/g, ' ').replace(/([\\`*_{}\[\]<>])/g, '\\$1');
      model.breakGroup(); model.change(model.text.slice(0, h.from) + '#'.repeat(h.depth) + ' ' + title + model.text.slice(h.to), 'tree', h.from);
      publish(); refreshSource(); refreshRendered(); break;
    }
  }
}

async function start() {
  model.load(welcome);
  editor = await Editor.make().config(ctx => {
    configureLayout(ctx);
    configureListIndent(ctx);
    ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, handlers: {
      ...options.handlers,
      folioColor: colorHandler,
      break(node, parent, state, info) {
        // Preserve upstream context rules; use invisible hard breaks for Typora compatibility.
        const result = defaultHandlers.break(node, parent, state, info);
        return result === '\\\n' ? '  \n' : result;
      },
    } }));
    ctx.set(rootCtx, $('rendered-editor')); ctx.set(defaultValueCtx, model.text);
    ctx.update(editorViewOptionsCtx, options => ({ ...options, editable: () => true, attributes: { 'aria-label': t('Markdown 렌더링 편집'), spellcheck: 'false' } }));
  }).use([...frontmatter, ...preserveSyntax]).use($prose(() => gapCursor())).use(commonmark).use($prose(() => tableClipboard((view, tr) => {
    flushRendered(); model.breakGroup(); view.dispatch(tr); flushRendered(); model.breakGroup(); publish();
  }, toast, syncRenderedTextSelection))).use($prose(() => columnResizing({ cellMinWidth: 40, defaultCellMinWidth: 100, handleWidth: 7 }))).use(gfm).use([...textColor, ...rawInline, ...rawBlock]).use(layoutConstraints).use($prose(() => renderedSearchPlugin(() => renderedSearch?.update()))).use(syncPlugin).create();
  renderedSearch = new RenderedSearch(() => editor.action(ctx => ctx.get(editorViewCtx)));
  baseline = editor.action(ctx => ctx.get(editorViewCtx).state.doc); refreshSource(); publish();
  formatToolbar = new FormatToolbar<FormatTarget>({ prepare: prepareFormat, capture: captureFormat, status: formatStatus, focus: focusFormat,
    heading: applyHeading, color: applyColor, exportWithoutColor, table: applyTable, copy: copyTable, insert: insertSizedTable,
    tableCellElement: () => editor.action(ctx => {
      const view = ctx.get(editorViewCtx), c = tableContext(view.state);
      return c ? view.nodeDOM(c.tableStart + c.map.map[c.top * c.map.width + c.left]) as HTMLElement : null;
    }),
  });
  formatToolbar.update();
  let messages = Promise.resolve();
  bridge?.addEventListener('message', event => { messages = messages.then(() => receive(event.data)).catch(error => { console.error(error); toast(t('요청을 처리하지 못했습니다. 원문을 확인해주세요.')); }); });
  window.folio = { receive, snapshot: () => { flushRendered(); return snapshot(); } };
  send({ type: 'ready' });
}

document.addEventListener('compositionstart', () => composing = true);
installImageClipboard({ begin: beginImageRequest,
  send: (requestId, images) => { if (pendingImage?.requestId === requestId) send({ type: 'importImages', requestId, images }); },
  cancel: requestId => { if (pendingImage?.requestId === requestId) pendingImage = null; }, notify: toast,
});
document.addEventListener('compositionend', () => { composing = false; if (mode === 'rendered') schedulePublish(); });
$('rendered-mode').onclick = () => void switchMode('rendered');
$('html-preview-mode').onclick = () => void switchHtmlView('preview');
$('html-split-mode').onclick = () => void switchHtmlView('split');
$('html-refresh').onclick = () => htmlPreview.show(model.text, documentId, true);
$('html-open').onclick = () => send({ type: 'command', name: 'openHtmlBrowser' });
$('source-mode').onclick = () => void switchMode('source');
$('undo').onclick = () => void history(); $('redo').onclick = () => void history(true);
$('find').onclick = () => void receive({ type: 'find' });
document.querySelectorAll<HTMLButtonElement>('[data-command]:not([data-command=table])').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => void command(b.dataset.command!); });
$('link-dialog').addEventListener('close', () => {
  const dialog = $('link-dialog') as HTMLDialogElement; if (dialog.returnValue !== 'insert') return;
  const form = dialog.querySelector('form')!; const data = new FormData(form);
  const url = String(data.get('url')); if (!/^https?:\/\//i.test(url)) { toast(t('http 또는 https 주소를 입력해주세요')); return; }
  const label = String(data.get('label')).replace(/[\[\]\\]/g, '\\$&');
  if (mode === 'source') {
    const range = source.state.selection.main; source.dispatch({ changes: { from: range.from, to: range.to, insert: `[${label}](${url.replace(/[()]/g, c => encodeURIComponent(c) === c ? `%${c.charCodeAt(0).toString(16)}` : encodeURIComponent(c))})` } }); source.focus();
  } else { editor.action(insert(`[${label}](<${url.replace(/[<>\n]/g, '')}>)`, true)); flushRendered(); }
});
document.addEventListener('click', e => {
  const link = e.target instanceof Element ? e.target.closest('#rendered-editor .ProseMirror a[href]') : null;
  if (!link) return;
  e.preventDefault();
  const href = link.getAttribute('href')!.trim();
  if (/^https?:\/\//i.test(href)) {
    if (bridge) send({ type: 'command', name: 'externalLink', url: href });
    else window.open(href, '_blank', 'noopener,noreferrer');
    return;
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(href) && !/^[a-z]:[\\/]/i.test(href)) return;
  const [encodedPath, fragment] = href.split('#', 2);
  const line = /^L([1-9]\d*)(?:-L\d+)?$/i.exec(fragment ?? '');
  if (!encodedPath) {
    if (line) void receive({ type: 'goToLine', documentId, line: Number(line[1]) });
    else if (fragment) jumpToFragment(fragment);
    return;
  }
  try {
    const path = decodeURIComponent(encodedPath);
    if (!/[\x00-\x1f]/.test(path) && !/^[\\/]{2}/.test(path))
      send({ type: 'command', name: 'openDocumentLink', path, line: line ? Number(line[1]) : 0 });
  } catch { toast(t('파일 링크의 경로를 읽을 수 없습니다.')); }
});
document.addEventListener('keydown', e => {
  if (e.target === $('image-zoom') && (e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) return;
  if (e.target instanceof Element && e.target.closest('.host-dialog,.host-bar,.host-sidebar,#host-menu,#host-grip')) return;
  if (e.target instanceof Element && e.target.closest('.mermaid-viewer')) return;
  if (e.isComposing || composing) return;
  if (mode === 'rendered' && renderedSearch?.handleKeydown(e)) return;
  if (e.target instanceof Element && e.target.closest('.cm-search') && !['f', 'h', 's', 'o', 'n'].includes(e.key.toLowerCase())) return;
  if (e.target instanceof Element && e.target.closest('#rendered-search') && e.key.toLowerCase() !== 'f') return;
  const inEditor = e.target instanceof Element && !!e.target.closest('.ProseMirror, .cm-editor');
  if (inEditor && mode === 'rendered') {
    const view = editor.action(ctx => ctx.get(editorViewCtx));
    const listShortcut = !view.composing && !e.ctrlKey && !e.altKey && !e.metaKey &&
      e.target === view.dom &&
      (e.key === 'Tab' || (!e.shiftKey && (e.key === 'Enter' || e.key === 'Backspace')));
    if (listShortcut || e.key === 'Enter') syncRenderedTextSelection(view);
    const state = view.state;
    if (state.selection instanceof GapCursor && e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); e.stopImmediatePropagation(); void applyTable(createParagraphNear); return;
    }
    const c = tableContext(state);
    if (!c && listShortcut) {
      const tr = listKey(state, e.shiftKey ? 'Shift-Tab' : e.key);
      if (tr) {
        e.preventDefault(); e.stopImmediatePropagation();
        flushRendered(); model.breakGroup();
        view.dispatch(tr.scrollIntoView());
        flushRendered(); model.breakGroup(); publish(); return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && appendTableRowAtEnd(state)) {
      e.preventDefault(); e.stopImmediatePropagation(); void applyTable(appendTableRowAtEnd); return;
    }
    if (c && e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.shiftKey && !goToNextCell(-1)(state)) {
        $('heading-picker').dispatchEvent(new Event('folio:show-toolbar'));
        $('heading-picker').focus();
      }
      else void applyTable(e.shiftKey ? goToNextCell(-1) : nextTableCell);
      return;
    }
    if (c && state.selection instanceof CellSelection && ['Delete', 'Backspace'].includes(e.key)) {
      e.preventDefault(); e.stopImmediatePropagation(); void applyTable('clear'); return;
    }
  }
  if (!(e.ctrlKey || e.metaKey)) return;
  const headingShortcut = e.altKey ? /^[0-6]$/.test(e.key) : e.ctrlKey && !e.metaKey && !e.shiftKey && /^[1-6]$/.test(e.key);
  if (kind === 'markdown' && inEditor && headingShortcut) { e.preventDefault(); e.stopImmediatePropagation(); void applyHeading(Number(e.key)); return; }
  if (e.target instanceof Element && e.target.closest('.format-popover')) return;
  const key = e.key.toLowerCase();
  if (kind === 'markdown' && inEditor && e.altKey && key === 'c') { e.preventDefault(); e.stopImmediatePropagation(); void command('code'); return; }
  const native: Record<string, string> = { s: e.shiftKey ? 'saveAs' : 'save', o: e.shiftKey ? 'recent' : 'open', n: 'new' };
  if (native[key]) { e.preventDefault(); e.stopImmediatePropagation(); send({ type: 'command', name: native[key] }); if (!bridge) toast(t('파일 열기·저장은 Windows 앱에서 사용할 수 있습니다')); }
  else if (key === 'z' || key === 'y') { e.preventDefault(); e.stopImmediatePropagation(); void history(key === 'y' || e.shiftKey); }
  else if (key === 'm' && e.shiftKey) { e.preventDefault(); void switchMode(mode === 'source' ? 'rendered' : 'source'); }
  else if (key === 'f') { e.preventDefault(); e.stopImmediatePropagation(); void receive({ type: 'find' }); }
  else if (key === 'h' && !e.altKey && !e.shiftKey && mode === 'source' && kind !== 'image') {
    e.preventDefault(); e.stopImmediatePropagation(); void receive({ type: 'find', replace: true });
  }
  else if (kind === 'markdown' && ['b', 'i'].includes(key)) { e.preventDefault(); e.stopImmediatePropagation(); void command(key === 'b' ? 'bold' : 'italic'); }
}, true);
function selectContextCell(event: MouseEvent) {
  if (mode !== 'rendered' || !(event.target instanceof Element)) return false;
  const cell = event.target.closest('td, th');
  if (!cell || !cell.closest('.ProseMirror')) return false;
  return editor.action(ctx => {
    const view = ctx.get(editorViewCtx), pos = view.posAtDOM(cell, 0), $pos = view.state.doc.resolve(pos);
    let cellPos = pos;
    for (let d = $pos.depth; d > 0; d--) if (['cell', 'header_cell'].includes($pos.node(d).type.spec.tableRole ?? '')) { cellPos = $pos.before(d); break; }
    let selected = false;
    if (view.state.selection instanceof CellSelection) view.state.selection.forEachCell((_node, p) => { if (p === cellPos) selected = true; });
    if (!selected) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(cellPos + 2))));
    return true;
  });
}
document.addEventListener('mousedown', e => {
  if (e.button === 2 && selectContextCell(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
document.addEventListener('contextmenu', e => {
  if (selectContextCell(e)) { e.preventDefault(); void formatToolbar?.open('context', undefined, { x: e.clientX, y: e.clientY }); }
});
void start().catch(error => { console.error(error); $('notice').hidden = false; $('notice').textContent = tr`편집기 초기화 실패: ${error.message}`; });
