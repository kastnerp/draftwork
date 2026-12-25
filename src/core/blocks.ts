import { Fragment, type Node } from '@tiptap/pm/model';
import type { EditorState, Selection, Transaction } from '@tiptap/pm/state';

/** Set on every transaction built by src/core, so the integrity plugin does not second-guess it as typing. */
export const CORE_OP = 'draftwork:op';

/** A core operation: null means "not possible, or nothing would change". */
export type Op = (state: EditorState) => Transaction | null;

export type Side = 'before' | 'after';
export interface BlockTarget {
  blockId: string;
  side: Side;
}

export interface FoundBlock {
  pos: number;
  node: Node;
}

/** Stand-in for a citation or footnote in block text, so offsets equal document offsets. */
export const ATOM = '\ufffc';

/** Text of a textblock with exactly one character per document position. */
export function blockText(block: Node | Fragment): string {
  let text = '';
  block.forEach((child) => {
    text += child.isText ? child.text : child.type.name === 'hardBreak' ? '\n' : ATOM;
  });
  return text;
}

/** Joins content and merges equal neighbouring text nodes, which Fragment.from would leave apart. */
export const joinFragments = (parts: Fragment[]): Fragment => parts.reduce((all, part) => all.append(part), Fragment.empty);

export function findBlock(doc: Node, id: string): FoundBlock | null {
  let found: FoundBlock | null = null;
  doc.descendants((node, pos) => {
    if (found || node.isInline) return false;
    if (node.attrs.id === id) found = { pos, node };
    return !found;
  });
  return found;
}

/** The top-level block the cursor is in, or the picture that is selected. */
export const topBlock = ({ $head, $from }: Selection): Node | null => ($head.depth ? $head.node(1) : $from.nodeAfter);

/** The text of a block. A picture has none, so there it is the picture itself. */
export const insideBlock = ({ pos, node }: FoundBlock) =>
  node.isAtom ? { from: pos, to: pos + 1 } : { from: pos + 1, to: pos + node.nodeSize - 1 };

export function coreTr(state: EditorState): Transaction {
  return state.tr.setMeta(CORE_OP, true);
}

export const changed = (tr: Transaction): Transaction | null =>
  tr.docChanged && !tr.doc.eq(tr.before) ? tr : null;
