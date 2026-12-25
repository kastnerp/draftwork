import { Selection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { changed, coreTr, findBlock } from './blocks';
import { newId } from './id';
import { insertBlocks } from './moves';

/**
 * Puts pictures below a top-level block, or in the place of an empty paragraph, with room to write on after them.
 * The cursor goes there, unless it is to `stay` where it is.
 */
export function insertImages(state: EditorState, imageIds: string[], blockId: string | null, stay = false): Transaction | null {
  const { image, paragraph } = state.schema.nodes;
  const found = blockId ? findBlock(state.doc, blockId) : null;
  const index = found ? state.doc.resolve(found.pos).index(0) : state.doc.childCount - 1;
  const beside = state.doc.child(index);
  const blank = beside.type === paragraph && !beside.content.size;
  const nodes = imageIds.map((imageId) => image.create({ id: newId(), imageId }));
  if (!nodes.length) return null;
  const last = nodes.at(-1)!.attrs.id;
  const next = state.doc.maybeChild(index + 1)?.type.name;
  if (!blank && (!next || ['outlineTopic', 'heading', 'image'].includes(next))) nodes.push(paragraph.create({ id: newId() }));
  const tr = insertBlocks(state, nodes, { blockId: beside.attrs.id, side: blank ? 'before' : 'after' })!;
  const below = tr.doc.resolve(findBlock(tr.doc, last)!.pos + 1);
  return tr.setSelection(stay ? state.selection.map(tr.doc, tr.mapping) : Selection.findFrom(below, 1, true)!);
}

export function setImageText(state: EditorState, pos: number, text: { caption?: string; alt?: string }): Transaction | null {
  if (state.doc.nodeAt(pos)?.type.name !== 'image') return null;
  const tr = coreTr(state);
  for (const [name, value] of Object.entries(text)) tr.setNodeAttribute(pos, name, value);
  return changed(tr);
}
