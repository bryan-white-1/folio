import { t } from './i18n';
import { $nodeSchema, $remark } from '@milkdown/kit/utils';
import remarkFrontmatter from 'remark-frontmatter';
import { readLayoutMetadata } from './layout-metadata';
import { readTextColors } from './text-color-markdown';

// Convert unsupported syntax before commonmark's normalizers can discard or expand it.
// Raw tokens are inert document atoms, never executable HTML.
type Ast = { type: string; value?: string; children?: Ast[]; listIndent?: number; position?: { start: { offset?: number }; end: { offset?: number } } };
export const listIndentStep = '&emsp;&emsp;';
export const frontmatter = $remark('folio-frontmatter', () => remarkFrontmatter, ['yaml', 'toml']);
export const preserveSyntax = $remark('folio-preserve-syntax', () => () => (tree, file) => {
  readLayoutMetadata(tree);
  readTextColors(tree);
  const source = String(file.value);
  function visit(parent: Ast) {
    parent.children = parent.children?.map(node => {
      const first = node.type === 'paragraph' && node.children?.[0];
      // GFM parses a task's empty placeholder as inline HTML after "[ ]".
      if (parent.type === 'listItem' && first && first.type === 'html' && node.children?.length === 1 &&
          /^<br\s*\/?\s*>$/i.test(first.value ?? '')) return { type: 'paragraph', children: [] };
      // Decode only explicit entities, leaving literal Unicode spaces intact.
      if (first && first.type === 'text' && first.value?.startsWith('\u2003\u2003')) {
        const start = first.position?.start.offset;
        let listIndent = 0;
        while (start !== undefined && source.startsWith(listIndentStep, start + listIndent * listIndentStep.length)) listIndent++;
        if (listIndent) {
          node.listIndent = listIndent;
          first.value = first.value.slice(listIndent * 2);
          if (!first.value) node.children!.shift();
        }
      }
      if (['html', 'definition', 'linkReference', 'imageReference', 'footnoteDefinition', 'footnoteReference', 'yaml', 'toml'].includes(node.type)) {
        const start = node.position?.start.offset; const end = node.position?.end.offset;
        const raw = start !== undefined && end !== undefined ? source.slice(start, end) : node.value ?? '';
        const block = ['root', 'blockquote', 'listItem'].includes(parent.type);
        // Milkdown writes an empty editable paragraph as <br />. Restore that paragraph.
        if (block && node.type === 'html' && /^<br\s*\/?\s*>$/i.test(raw.trim())) return { type: 'paragraph', children: [] };
        return { type: block ? 'folioRawBlock' : 'folioRawInline', value: raw };
      }
      visit(node); return node;
    });
  }
  visit(tree as Ast);
});

const attrs = { raw: { default: '' } };
export const rawInline = $nodeSchema('folio_raw_inline', () => ({
  inline: true, group: 'inline', atom: true, attrs,
  parseDOM: [{ tag: 'span[data-folio-raw]', getAttrs: dom => ({ raw: dom.getAttribute('data-folio-raw') ?? '' }) }],
  toDOM: node => /^<br\s*\/?\s*>$/i.test(node.attrs.raw) ? ['br', { 'data-folio-raw': node.attrs.raw }] : ['span', { 'data-folio-raw': node.attrs.raw, class: 'raw-inline', title: t('원문을 보존한 구간') }, node.attrs.raw],
  parseMarkdown: { match: node => node.type === 'folioRawInline', runner: (state, node, type) => { state.addNode(type, { raw: node.value }); } },
  toMarkdown: { match: node => node.type.name === 'folio_raw_inline', runner: (state, node) => { state.addNode('html', undefined, node.attrs.raw); } },
}));
export const rawBlock = $nodeSchema('folio_raw_block', () => ({
  group: 'block', atom: true, attrs,
  parseDOM: [{ tag: 'div[data-folio-raw]', getAttrs: dom => ({ raw: dom.getAttribute('data-folio-raw') ?? '' }) }],
  toDOM: node => /^<br\s*\/?\s*>$/i.test(node.attrs.raw.trim())
    ? ['div', { 'data-folio-raw': node.attrs.raw, class: 'raw-break', 'aria-label': t('빈 줄') }]
    : ['div', { 'data-folio-raw': node.attrs.raw, class: 'raw-block' }, ['span', { class: 'raw-label' }, t('원문 보존 구간')], ['pre', {}, node.attrs.raw]],
  parseMarkdown: { match: node => node.type === 'folioRawBlock', runner: (state, node, type) => { state.addNode(type, { raw: node.value }); } },
  toMarkdown: { match: node => node.type.name === 'folio_raw_block', runner: (state, node) => { state.addNode('html', undefined, node.attrs.raw); } },
}));
