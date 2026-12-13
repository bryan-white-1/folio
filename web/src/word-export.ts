import {
  AlignmentType, Bookmark, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, InternalHyperlink, LevelFormat, LineRuleType,
  Packer, Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType,
  type ILevelsOptions, type IParagraphOptions, type IRunOptions, type IStylesOptions, type ParagraphChild,
} from 'docx';
import GithubSlugger from 'github-slugger';
import type { Nodes, PhrasingContent, Root, RootContent } from 'mdast';
import { markdownTree } from './markdown-tree';
import { readLayoutMetadata } from './layout-metadata';
import { inspectTextColors } from './text-color-markdown';
import type { Picture } from './word-media';

const pageWidth = 11906, pageHeight = 16838, margin = 1440;
const bodyWidth = (pageWidth - margin * 2) / 15;
const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const codeFont = { ascii: 'Consolas', hAnsi: 'Consolas', eastAsia: 'Malgun Gothic' };
type Block = Paragraph | Table;
type Context = { depth: number; indent: number; width: number; quoted?: boolean };

const ink = '1F2937';
const hairline = { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' };
const cellPadding = { top: 85, bottom: 85, left: 140, right: 140 };

// Sizes are half-points, paragraph gaps are twips and automatic line heights are 240ths of a line.
function headingStyle(level: number, size: number, before: number, after: number) {
  return {
    run: { size, bold: true, color: ink },
    paragraph: { outlineLevel: level - 1, keepNext: true, keepLines: true,
      spacing: { before, after, line: 288, lineRule: LineRuleType.AUTO },
      border: level === 2 ? { bottom: { ...hairline, space: 4 } } : undefined },
  };
}

const wordStyles: IStylesOptions = {
  default: {
    document: {
      run: { font: { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: 'Malgun Gothic' }, size: 22, color: ink },
      paragraph: { spacing: { after: 160, line: 324, lineRule: LineRuleType.AUTO } },
    },
    heading1: headingStyle(1, 46, 360, 220),
    heading2: headingStyle(2, 34, 360, 160),
    heading3: headingStyle(3, 28, 260, 100),
    heading4: headingStyle(4, 24, 220, 80),
    heading5: headingStyle(5, 22, 180, 80),
    heading6: headingStyle(6, 22, 160, 60),
    listParagraph: { paragraph: { spacing: { after: 80 }, contextualSpacing: false } },
  },
  paragraphStyles: [
    { id: 'FolioQuote', name: 'Folio Quote', basedOn: 'Normal', next: 'Normal', run: { color: '4B5563' },
      paragraph: { border: { left: { ...hairline, size: 16, space: 8 } }, spacing: { before: 100, after: 160 } } },
    { id: 'FolioCode', name: 'Folio Code', basedOn: 'Normal', next: 'Normal', run: { font: codeFont, size: 20 },
      paragraph: { shading: { fill: 'F3F5F7' }, spacing: { before: 120, after: 160, line: 300, lineRule: LineRuleType.AUTO } } },
    { id: 'FolioCell', name: 'Folio Table Text', basedOn: 'Normal', run: { size: 20 },
      paragraph: { spacing: { before: 0, after: 0, line: 288, lineRule: LineRuleType.AUTO } } },
  ],
};

function pictureRun(picture: Picture, alt: string, maxWidth: number, requested?: number, title = alt) {
  const width = Math.min(maxWidth, requested || picture.width);
  const scale = Math.min(width / picture.width, 930 / picture.height);
  return new ImageRun({ ...picture, transformation: {
    width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)),
  }, altText: { name: alt, description: alt, title } });
}

export type WordInput = { text: string; tree?: Root; imageLabel: string; diagramLabel: string };
export type PictureSource = 'image' | 'diagram';

// Runs once in a dedicated worker. Its tree belongs to this export, including
// when the editor supplied a structured clone of its cached analysis.
export async function buildWord({ text, tree = markdownTree(text), imageLabel, diagramLabel }: WordInput,
  loadPicture: (type: PictureSource, source: string) => Promise<Picture>) {
  const definitions = new Map<string, string>();
  const anchors = new Map<string, string>(), bookmarks = new Map<Nodes, string>();
  const slugger = new GithubSlugger();
  const numbering: { reference: string; levels: ILevelsOptions[] }[] = [];
  const pictures = new Map<string, Promise<Picture>>();
  const diagrams = new Map<string, Promise<Picture>>();
  const warnings: string[] = [];
  function walk(node: Nodes, visit: (node: Nodes) => void) {
    visit(node);
    if ('children' in node) node.children.forEach(n => walk(n, visit));
  }
  walk(tree, n => { if (n.type === 'definition' && !definitions.has(n.identifier)) definitions.set(n.identifier, n.url); });
  walk(tree, n => {
    if (n.type === 'imageReference' && definitions.has(n.identifier))
      Object.assign(n, { type: 'image', url: definitions.get(n.identifier) });
  });
  readLayoutMetadata(tree);
  const { tags, leaves } = inspectTextColors(tree);
  const plain = (n: Nodes): string => tags.has(n) ? '' : 'value' in n ? n.value : 'children' in n ? n.children.map(plain).join('') : '';
  const raw = (n: Nodes) => text.slice(n.position?.start.offset, n.position?.end.offset);
  walk(tree, n => {
    if (n.type !== 'heading') return;
    const id = 'folio_' + (anchors.size + 1);
    anchors.set(slugger.slug(plain(n)), id); bookmarks.set(n, id);
  });
  function warn(n: Nodes, label: string) { warnings.push('L' + (n.position?.start.line ?? 1) + ' · ' + label); }
  function runs(value: string, style: IRunOptions = {}) {
    return value.split('\n').map((line, index) => new TextRun({ ...style, text: line, break: index ? 1 : undefined }));
  }
  function link(url: string, children: ParagraphChild[]): ParagraphChild[] {
    if (url.startsWith('#')) {
      try {
        const anchor = anchors.get(decodeURIComponent(url.slice(1)));
        if (anchor) return [new InternalHyperlink({ anchor, children })];
      } catch { /* Keep the visible label for an invalid fragment. */ }
    } else if (/^(https?:\/\/|mailto:)/i.test(url)) return [new ExternalHyperlink({ link: url, children })];
    else if (url) return [...children, new TextRun(' (' + url + ')')];
    return children;
  }
  async function inline(nodes: PhrasingContent[], width: number, style: IRunOptions = {}) {
    const result: ParagraphChild[] = [];
    for (const n of nodes) {
      if (tags.has(n)) continue;
      switch (n.type) {
        case 'text': result.push(new TextRun({ ...style, color: leaves.get(n)?.slice(1) ?? style.color, text: n.value.replace(/\n/g, ' ') })); break;
        case 'break': result.push(new TextRun({ break: 1 })); break;
        case 'inlineCode': result.push(new TextRun({ ...style, font: codeFont, text: n.value })); break;
        case 'strong': case 'emphasis': case 'delete':
          result.push(...await inline(n.children, width, { ...style, [n.type === 'strong' ? 'bold' : n.type === 'emphasis' ? 'italics' : 'strike']: true })); break;
        case 'link': case 'linkReference':
          result.push(...link(n.type === 'link' ? n.url : definitions.get(n.identifier) ?? '', await inline(n.children, width, { ...style, style: 'Hyperlink' }))); break;
        case 'image': {
          const alt = n.alt || imageLabel;
          if (/^https?:\/\//i.test(n.url)) { result.push(...link(n.url, [new TextRun({ text: alt, style: 'Hyperlink' })])); break; }
          try {
            if (!pictures.has(n.url)) pictures.set(n.url, loadPicture('image', n.url));
            result.push(pictureRun(await pictures.get(n.url)!, alt, width, (n as { folioWidth?: number }).folioWidth, n.title ?? alt));
          } catch { warn(n, alt); result.push(new TextRun('[' + alt + ']')); }
          break;
        }
        default: result.push(...runs(raw(n), style));
      }
    }
    return result;
  }
  async function table(n: Extract<Nodes, { type: 'table' }>, ctx: Context) {
    const cols = n.children.reduce((max, row) => Math.max(max, row.children.length), 0);
    const widths = Array.from({ length: cols }, (_, i) => (n as { folioWidths?: number[] }).folioWidths?.[i] ?? 0);
    const specified = widths.reduce((a, b) => a + b, 0), autos = widths.filter(w => !w).length;
    const weights = widths.map(w => w || Math.max(40, (ctx.width - specified) / autos));
    const sum = weights.reduce((a, b) => a + b, 0);
    const grid = weights.map(w => Math.max(1, Math.round(ctx.width * 15 * w / sum)));
    const rows: TableRow[] = [];
    for (const [index, row] of n.children.entries()) {
      const cells: TableCell[] = [];
      for (const [col, size] of grid.entries()) {
        const innerWidth = Math.max(1, (size - cellPadding.left - cellPadding.right) / 15);
        const children = await inline(row.children[col]?.children ?? [], innerWidth, { bold: index === 0 });
        cells.push(new TableCell({ width: { size, type: WidthType.DXA }, shading: index === 0 ? { fill: 'F3F5F7' } : undefined, children: [
          new Paragraph({ style: 'FolioCell', alignment: n.align?.[col] ?? AlignmentType.LEFT, children }),
        ] }));
      }
      rows.push(new TableRow({ tableHeader: index === 0, children: cells }));
    }
    return new Table({ rows, columnWidths: grid, width: { size: Math.round(ctx.width * 15), type: WidthType.DXA },
      layout: TableLayoutType.FIXED, margins: cellPadding, borders: { top: hairline, bottom: hairline,
        left: hairline, right: hairline, insideHorizontal: hairline, insideVertical: hairline } });
  }
  async function blocks(nodes: RootContent[], ctx: Context): Promise<Block[]> {
    const result: Block[] = [];
    const para = (options: IParagraphOptions) => new Paragraph({ indent: { left: ctx.indent }, ...options });
    for (const n of nodes) {
      switch (n.type) {
        case 'paragraph': result.push(para({ style: ctx.quoted ? 'FolioQuote' : undefined, children: await inline(n.children, ctx.width) })); break;
        case 'heading': result.push(para({ heading: headings[n.depth - 1], children: [
          new Bookmark({ id: bookmarks.get(n)!, children: await inline(n.children, ctx.width) }),
        ] })); break;
        case 'blockquote':
          result.push(...await blocks(n.children, { ...ctx, quoted: true, indent: ctx.indent + 360, width: Math.max(32, ctx.width - 24) })); break;
        case 'thematicBreak': result.push(para({ border: { bottom: hairline }, spacing: { before: 180, after: 180, line: 20, lineRule: LineRuleType.EXACT } })); break;
        case 'code': {
          if (n.lang?.toLowerCase() === 'mermaid') {
            try {
              if (!diagrams.has(n.value)) diagrams.set(n.value, loadPicture('diagram', n.value));
              result.push(para({ children: [pictureRun(await diagrams.get(n.value)!, diagramLabel, ctx.width)] }));
              break;
            } catch (e) { warn(n, e instanceof Error ? e.message : diagramLabel); }
          }
          result.push(para({ style: 'FolioCode', children: runs(n.value) })); break;
        }
        case 'list': {
          const level = Math.min(8, ctx.depth);
          const left = ctx.indent + 360, width = Math.max(32, ctx.width - 24);
          const references = new Map<string, string>();
          for (const item of n.children) {
            const [first, ...rest] = item.children;
            const children = first?.type === 'paragraph' ? await inline(first.children, width) : [];
            const checkbox = typeof item.checked === 'boolean' ? (item.checked ? '☑' : '☐') : undefined;
            const marker = n.ordered ? '%' + (level + 1) + '.' : checkbox ?? '•';
            let reference = references.get(marker);
            if (!reference) {
              reference = 'list_' + numbering.length;
              references.set(marker, reference);
              numbering.push({ reference, levels: [{ level, start: n.start ?? 1, format: n.ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
                text: marker, style: { paragraph: { indent: { left, hanging: 240 } },
                  run: !n.ordered && checkbox ? { font: 'Segoe UI Symbol' } : undefined } }] });
            }
            if (n.ordered && checkbox) children.unshift(new TextRun(checkbox + ' '));
            result.push(new Paragraph({ numbering: { reference, level }, children }));
            result.push(...await blocks(first?.type === 'paragraph' ? rest : item.children, { depth: ctx.depth + 1, indent: left, width }));
          }
          break;
        }
        case 'table': result.push(await table(n, ctx)); break;
        case 'definition': break;
        default: result.push(para({ children: runs(raw(n)) }));
      }
    }
    return result;
  }
  const children = await blocks(tree.children, { depth: 0, indent: 0, width: bodyWidth });
  const doc = new Document({ creator: 'Folio', numbering: { config: numbering },
    styles: wordStyles,
    sections: [{ properties: { page: { size: { width: pageWidth, height: pageHeight },
      margin: { top: margin, bottom: margin, left: margin, right: margin } } }, children: children.length ? children : [new Paragraph('')] }],
  });
  return { blob: await Packer.toBlob(doc), warnings };
}
