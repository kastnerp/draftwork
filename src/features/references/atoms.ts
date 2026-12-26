import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { useEffect } from 'react';
import { changed, coreTr } from '../../core/blocks';
import type { CitationAttrs } from '../../editor/nodes';

const cache = new WeakMap<Node, string[]>();

/** Ids of the works a document cites, in order of appearance. Cached, because every citation on the page asks. */
export function citedIds(doc: Node): string[] {
  let ids = cache.get(doc);
  if (!ids) {
    const found = new Set<string>();
    doc.descendants((node) => {
      if (node.type.name === 'citation') for (const id of node.attrs.refIds) found.add(id);
    });
    cache.set(doc, (ids = [...found]));
  }
  return ids;
}

/**
 * Puts a citation or footnote at the cursor, behind any selected text. Null in an outline topic,
 * which holds plain text only. Not marked as a core operation: like typing, it belongs to the
 * rewritten sentence it lands in.
 */
export function insertAtom(state: EditorState, node: Node): Transaction | null {
  const $pos = state.doc.resolve(state.selection.to);
  if (!$pos.parent.canReplaceWith($pos.index(), $pos.index(), node.type)) return null;
  const before = $pos.parent.textBetween(Math.max(0, $pos.parentOffset - 1), $pos.parentOffset, '', '\ufffc');
  const spaced = node.type.name === 'citation' && before !== '' && !/[\s([“‘"'—–/]/.test(before);
  const marks = $pos.marks();
  const tr = state.tr.insert($pos.pos, [...(spaced ? [state.schema.text(' ', marks)] : []), node.mark(marks)]);
  return tr.setSelection(TextSelection.create(tr.doc, $pos.pos + (spaced ? 1 : 0) + node.nodeSize)).scrollIntoView();
}

export const insertCitation = (refIds: string[], locator: string) => (state: EditorState) =>
  insertAtom(state, state.schema.nodes.citation.create({ refIds, locator }));

export interface PlacedCitation extends CitationAttrs {
  pos: number;
}

export function selectedCitation({ selection }: EditorState): PlacedCitation | null {
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'citation') return null;
  return { pos: selection.from, refIds: selection.node.attrs.refIds, locator: selection.node.attrs.locator };
}

/** Changes a citation and keeps it selected. Without any source left it is removed. */
export const updateCitation = ({ pos, refIds, locator }: PlacedCitation) => (state: EditorState): Transaction | null => {
  const node = state.doc.nodeAt(pos);
  if (node?.type.name !== 'citation') return null;
  if (!refIds.length) return coreTr(state).delete(pos, pos + node.nodeSize);
  const tr = coreTr(state).setNodeMarkup(pos, null, { refIds, locator });
  return changed(tr.setSelection(NodeSelection.create(tr.doc, pos)));
};

/** Enter opens a citation or footnote that is selected on its own, for people who reach it with the arrow keys. */
export function useEnterOnAtom(editor: Editor, selected: boolean, open: () => void): void {
  useEffect(() => {
    if (!selected) return;
    const { dom } = editor.view;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.isComposing || !(editor.state.selection instanceof NodeSelection)) return;
      event.preventDefault();
      event.stopPropagation();
      open();
    };
    dom.addEventListener('keydown', onKeyDown, true);
    return () => dom.removeEventListener('keydown', onKeyDown, true);
  });
}
