import { TextSelection, type EditorState, type Transaction } from '@milkdown/kit/prose/state';
import { liftListItem, sinkListItem, splitListItem } from '@milkdown/kit/prose/schema-list';
import { liftTarget } from '@milkdown/kit/prose/transform';
import { paragraphSchema } from '@milkdown/kit/preset/commonmark';
import { remarkStringifyOptionsCtx } from '@milkdown/kit/core';
import type { Ctx } from '@milkdown/kit/ctx';
import { splitTaskItem } from './task-commands';
import { listIndentStep } from './preserved-markdown';

// A first item has no preceding sibling to hold a continuation. Preserve its
// extra indentation (and subsequent Tabs) without creating a phantom list item.
export function configureListIndent(ctx: Ctx) {
  // Without a blank line Markdown treats the outdented paragraph as a
  // lazy continuation of the last nested item.
  ctx.update(remarkStringifyOptionsCtx, options => ({
    ...options, join: [...(options.join ?? []), (left, right, parent) =>
      parent.type === 'listItem' && left.type === 'list' && right.type === 'paragraph' ? 1 : undefined],
  }));
  ctx.update(paragraphSchema.key, prev => ctx => {
    const base = prev(ctx);
    return {
      ...base, attrs: { ...base.attrs, listIndent: { default: 0 } },
      toDOM: node => node.attrs.listIndent
        ? ['p', { style: `padding-inline-start:${node.attrs.listIndent * 30}px` }, 0]
        : base.toDOM!(node),
      parseMarkdown: { ...base.parseMarkdown, runner: (state, node, type) => {
        if (!node.listIndent) return base.parseMarkdown.runner(state, node, type);
        state.openNode(type, { listIndent: node.listIndent }).next(node.children).closeNode();
      } },
      toMarkdown: { ...base.toMarkdown, runner: (state, node) => {
        if (!node.attrs.listIndent) return base.toMarkdown.runner(state, node);
        state.openNode('paragraph');
        state.addNode('html', undefined, listIndentStep.repeat(node.attrs.listIndent));
        state.next(node.content).closeNode();
      } },
    };
  });
}

function liftParagraph(tr: Transaction) {
  const { $from } = tr.selection;
  const range = $from.blockRange();
  const outsideList = $from.depth - 3; // paragraph → item → list → container
  if (!range || liftTarget(range) !== outsideList) return false;
  tr.lift(range, outsideList);
  return true;
}

export function listKey(state: EditorState, key: string): Transaction | undefined {
  const { selection, schema } = state;
  if (!(selection instanceof TextSelection) || !selection.$cursor) return;
  const $pos = selection.$cursor;
  if ($pos.parent.type !== schema.nodes.paragraph) return;
  const itemType = schema.nodes.list_item;
  const item = $pos.node(-1);
  const inItem = item.type === itemType;
  const marked = inItem && $pos.index(-1) === 0;
  const size = $pos.parent.content.size;
  const extra: number = $pos.parent.attrs.listIndent;
  if (!inItem && !extra) return;

  if (marked) {
    if (key === 'Backspace' && !size && item.childCount === 1) {
      const tr = state.tr;
      if ($pos.index(-2)) return tr.join($pos.before(-1));
      if (liftParagraph(tr)) return tr.setNodeAttribute(tr.selection.$from.before(), 'listIndent', 1);
      return;
    }
    let command;
    if (key === 'Tab') command = sinkListItem(itemType);
    if (key === 'Shift-Tab') command = liftListItem(itemType);
    if (key === 'Enter' && size) command = item.attrs.checked == null ? splitListItem(itemType) : splitTaskItem;
    let result: Transaction | undefined;
    command?.(state, tr => { result = tr; });
    return result;
  }

  // Never run a list-item command on a continuation: that moves the owner
  // (including its previous text, number or checkbox) along with this line.
  if (key === 'Tab') return state.tr.setNodeAttribute($pos.before(), 'listIndent', extra + 1);
  if (key === 'Shift-Tab' || (key === 'Backspace' && !size)) {
    const tr = state.tr;
    if (extra) return tr.setNodeAttribute($pos.before(), 'listIndent', extra - 1);
    liftParagraph(tr);
    return tr;
  }
  if (key === 'Enter' && !size) {
    const tr = state.tr;
    if (extra) tr.setNodeAttribute($pos.before(), 'listIndent', 0);
    // Exit contiguous lists only, retaining any enclosing quote.
    while (tr.selection.$from.node(-1).type === itemType) {
      if (!liftParagraph(tr)) break;
    }
    return tr;
  }
}
