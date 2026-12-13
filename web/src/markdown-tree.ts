import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';

// Keep destination offsets from the same CommonMark parse used by the editor.
const destinations = new WeakMap<object, { from: number; to: number }>();
const trackDestination: import('mdast-util-from-markdown').Handle = function (token) {
  const angle = token.type.endsWith('Literal') ? 1 : 0;
  destinations.set(this.stack[this.stack.length - 1], { from: token.start.offset + angle, to: token.end.offset - angle });
};
export function imageDestinations(text: string, alreadyEmbedded = false) {
  const tree = markdownTree(text);
  const used = new Set<string>();
  const nodes: (import('mdast').Image | import('mdast').Definition)[] = [];
  function visit(node: import('mdast').Nodes) {
    if (node.type === 'imageReference') used.add(node.identifier);
    if (node.type === 'image' || node.type === 'definition') nodes.push(node);
    if ('children' in node) node.children.forEach(visit);
  }
  visit(tree);
  const result: { from: number; to: number; url?: string }[] = [];
  const defined = new Set<string>();
  const encoder = new TextEncoder();
  let offset = 0, bytes = 0;
  for (const node of nodes) {
    if (node.type === 'definition') {
      if (!used.has(node.identifier) || defined.has(node.identifier)) continue;
      defined.add(node.identifier);
    }
    const range = destinations.get(node);
    const embedded = node.url.startsWith('data:image/');
    if (embedded && alreadyEmbedded) continue;
    if (!range || !node.url || (!embedded && /^(?:[a-z][a-z0-9+.-]*:|[/#])/i.test(node.url))) continue;
    bytes += encoder.encode(text.slice(offset, range.from)).length;
    const from = bytes;
    bytes += encoder.encode(text.slice(range.from, range.to)).length;
    result.push({ from, to: bytes, url: embedded ? undefined : node.url });
    offset = range.to;
  }
  return result;
}

const parser = unified().data('fromMarkdownExtensions', [{ enter: {
  resourceDestinationRaw: trackDestination, resourceDestinationLiteral: trackDestination,
  definitionDestinationRaw: trackDestination, definitionDestinationLiteral: trackDestination,
} }]).use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ['yaml', 'toml']);
let cached: { text: string; tree: ReturnType<typeof parser.parse> } | undefined;

// Consumers share this tree and must leave it unchanged.
export function cachedMarkdownTree(text: string) {
  return cached?.text === text ? cached.tree : undefined;
}

export function markdownTree(text: string) {
  if (cached?.text !== text) cached = { text, tree: parser.parse(text) };
  return cached.tree;
}

// Markdown block positions are ordered and include their container syntax.
export function blocksInRange(text: string, from: number, to: number) {
  const nodes = markdownTree(text).children;
  let low = 0, high = nodes.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (nodes[mid].position!.end.offset! < from) low = mid + 1;
    else high = mid;
  }
  let end = low;
  while (end < nodes.length && nodes[end].position!.start.offset! <= to) end++;
  return nodes.slice(low, end);
}
