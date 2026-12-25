import type { EditorState, Transaction } from '@tiptap/pm/state';
import { changed, coreTr, findBlock } from './blocks';
import { newId } from './id';
import { insertBlocks } from './moves';

/** Puts pictures below a top-level block, or in the place of an empty paragraph, with room to write on after them. */
export function insertImages(state: EditorState, imageIds: string[], blockId: string | null): Transaction | null {
  const { image, paragraph } = state.schema.nodes;
  const found = blockId ? findBlock(state.doc, blockId) : null;
  const beside = found ? state.doc.child(state.doc.resolve(found.pos).index(0)) : state.doc.lastChild!;
  const blank = beside.type === paragraph && !beside.content.size;
  const nodes = imageIds.map((imageId) => image.create({ id: newId(), imageId }));
  if (!nodes.length) return null;
  if (!blank && beside === state.doc.lastChild) nodes.push(paragraph.create({ id: newId() }));
  return insertBlocks(state, nodes, { blockId: beside.attrs.id, side: blank ? 'before' : 'after' });
}

export function setImageText(state: EditorState, pos: number, text: { caption?: string; alt?: string }): Transaction | null {
  if (state.doc.nodeAt(pos)?.type.name !== 'image') return null;
  const tr = coreTr(state);
  for (const [name, value] of Object.entries(text)) tr.setNodeAttribute(pos, name, value);
  return changed(tr);
}
