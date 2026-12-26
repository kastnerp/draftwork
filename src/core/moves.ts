import { Fragment, type Node } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { changed, coreTr, findBlock, type BlockTarget, type Side } from './blocks';
import { newId } from './id';
import { refreshSentence, sentenceBlocks, type Sentence, type SentenceBlock } from './sentences';

/** In front of sentence `index` of a paragraph (index = length appends), or in a new paragraph beside a block. */
export type SentenceTarget = { blockId: string; index: number } | { blockId: string; newParagraph: Side };

type Piece = { content: Fragment; index: number | null };

function hasBreak(content: Fragment): boolean {
  let found = false;
  content.forEach((n) => (found ||= n.type.name === 'hardBreak'));
  return found;
}

/** Joins sentences with one space, keeping the original spacing between two that were neighbours already. */
function compose(state: EditorState, block: SentenceBlock, pieces: Piece[]): { content: Fragment; offsets: number[] } {
  const space = Fragment.from(state.schema.text(' '));
  const offsets: number[] = [];
  let content = Fragment.empty;
  let lastKept = -1;

  /** The original whitespace in front of sentence `i`. */
  const before = (i: number) =>
    block.node.content.cut(block.sentences[i - 1].to - block.pos - 1, block.sentences[i].from - block.pos - 1);

  const gap = (index: number | null, previous: number | null): Fragment => {
    if (!index) return space;
    if (previous === index - 1) return before(index);
    // Sentences left from here: a line break among the removed gaps still separates what remains.
    for (let i = index; i > Math.max(lastKept, 0); i--) if (hasBreak(before(i))) return before(i);
    return space;
  };

  pieces.forEach((piece, i) => {
    if (i > 0) content = content.append(gap(piece.index, pieces[i - 1].index));
    offsets.push(content.size);
    content = content.append(piece.content);
    if (piece.index !== null) lastKept = piece.index;
  });
  return { content, offsets };
}

/** Replaces only the stretch between the sentences that stay put, so positions in those keep their place. */
function replaceChanged(tr: Transaction, start: number, block: SentenceBlock, pieces: Piece[], content: Fragment, offsets: number[]): void {
  const old = block.sentences;
  const most = Math.min(old.length, pieces.length);
  let head = 0;
  while (head < most && pieces[head].index === head) head++;
  if (head === old.length && head === pieces.length) return;
  let tail = 0;
  while (tail < most - head && pieces[pieces.length - 1 - tail].index === old.length - 1 - tail) tail++;

  const shift = start - block.pos - 1;
  const from = head ? old[head - 1].to + shift : start;
  const to = tail ? old[old.length - tail].from + shift : start + block.node.content.size;
  const middle = content.cut(
    head ? offsets[head - 1] + pieces[head - 1].content.size : 0,
    tail ? offsets[pieces.length - tail] : content.size,
  );
  tr.replaceWith(from, to, middle);
}

/** Deletes a block and any list item, list or quote that only held it. Leaves it empty where the schema needs a block. */
function deleteBlock(tr: Transaction, pos: number): void {
  const $pos = tr.doc.resolve(pos);
  let depth = $pos.depth;
  let [from, to] = [pos, pos + $pos.nodeAfter!.nodeSize];
  while (depth > 0 && $pos.node(depth).childCount === 1) {
    [from, to] = [$pos.before(depth), $pos.after(depth)];
    depth--;
  }
  const index = $pos.index(depth);
  if ($pos.node(depth).canReplace(index, index + 1)) tr.delete(from, to);
}

/** Adds a paragraph beside a block; beside a list item's own text it adds a list item. */
function insertParagraph(tr: Transaction, beside: { pos: number; node: Node }, side: Side, paragraph: Node): number {
  const $pos = tr.doc.resolve(beside.pos);
  const { parent } = $pos;
  const inItem = (parent.type.name === 'listItem' || parent.type.name === 'taskItem') && $pos.index() === 0;
  const node = inItem ? parent.type.create({ id: newId() }, paragraph) : paragraph;
  const at = inItem
    ? side === 'before' ? $pos.before() : $pos.after()
    : side === 'before' ? beside.pos : beside.pos + beside.node.nodeSize;
  tr.insert(at, node);
  return inItem ? at + 1 : at;
}

function place(state: EditorState, removed: Sentence[], contents: Fragment[], target: SentenceTarget | null): Transaction | null {
  const blocks = new Map(sentenceBlocks(state.doc).map((b) => [b.id, b]));
  const gone = new Map<string, Set<number>>();
  for (const { blockId, index } of removed) gone.set(blockId, (gone.get(blockId) ?? new Set()).add(index));

  const targetBlock = target && blocks.get(target.blockId);
  if (target && !targetBlock) return null;
  const intoBlock = target && 'index' in target ? target : null;

  const tr = coreTr(state);
  /** A position as it was after `step` steps, brought up to date. */
  const now = ({ pos, step }: { pos: number; step: number }) => tr.mapping.slice(step).map(pos);
  let caret: { pos: number; step: number } | null = null;

  if (target && 'newParagraph' in target) {
    // A paragraph that moves as a whole keeps its id, so notes and links still find it.
    const whole = [...gone].find(([id, set]) => blocks.get(id)!.type === 'paragraph' && set.size === blocks.get(id)!.sentences.length);
    const { content } = compose(state, targetBlock!, contents.map((c) => ({ content: c, index: null })));
    const paragraph = state.schema.nodes.paragraph.create({ id: whole?.[0] ?? newId() }, content);
    const pos = insertParagraph(tr, targetBlock!, target.newParagraph, paragraph) + 1;
    caret = { pos, step: tr.steps.length };
  }

  const emptied: { pos: number; step: number }[] = [];
  for (const block of blocks.values()) {
    const isTarget = block.id === intoBlock?.blockId;
    if (!isTarget && !gone.has(block.id)) continue;
    const kept = block.sentences.map((s, index): Piece => ({ content: s.content, index }));
    const at = isTarget ? Math.min(Math.max(intoBlock!.index, 0), kept.length) : 0;
    const stays = (piece: Piece) => !gone.get(block.id)?.has(piece.index!);
    const head = kept.slice(0, at).filter(stays);
    const arriving = isTarget ? contents.map((content): Piece => ({ content, index: null })) : [];
    const pieces = [...head, ...arriving, ...kept.slice(at).filter(stays)];

    const { content, offsets } = compose(state, block, pieces);
    const pos = tr.mapping.map(block.pos);
    replaceChanged(tr, pos + 1, block, pieces, content, offsets);
    const step = tr.steps.length;
    // Whitespace in front of the first sentence stays when that sentence does.
    const lead = pieces[0]?.index === 0 ? block.sentences[0].from - block.pos - 1 : 0;
    if (isTarget) caret = { pos: pos + 1 + lead + offsets[head.length], step };
    if (!pieces.length) emptied.push({ pos, step });
  }

  for (const block of emptied) deleteBlock(tr, now(block));
  if (caret) tr.setSelection(TextSelection.create(tr.doc, now(caret)));
  return changed(tr);
}

function current(state: EditorState, sentences: Sentence[]): Sentence[] | null {
  const byKey = new Map<string, Sentence>();
  for (const sentence of sentences) {
    const now = refreshSentence(state.doc, sentence);
    if (!now) return null;
    byKey.set(now.key, now);
  }
  return byKey.size ? [...byKey.values()].sort((a, b) => a.from - b.from) : null;
}

const intoHeading = (state: EditorState, target: SentenceTarget) =>
  'index' in target && findBlock(state.doc, target.blockId)?.node.type.name === 'heading';

/** Moves sentences, in document order, to one place. Paragraphs left empty are removed. Headings neither give nor take sentences. */
export function moveSentences(state: EditorState, sentences: Sentence[], target: SentenceTarget): Transaction | null {
  const moving = current(state, sentences);
  if (!moving || intoHeading(state, target)) return null;
  if (moving.some((s) => state.doc.resolve(s.from).parent.type.name === 'heading')) return null;
  return place(state, moving, moving.map((s) => s.content), target);
}

export function removeSentences(state: EditorState, sentences: Sentence[]): Transaction | null {
  const removing = current(state, sentences);
  return removing && place(state, removing, [], null);
}

export function insertSentences(state: EditorState, contents: Fragment[], target: SentenceTarget): Transaction | null {
  const filled = contents.filter((c) => c.size);
  return filled.length && !intoHeading(state, target) ? place(state, [], filled, target) : null;
}

/** Puts one text in the place of `at` and removes the other sentences. All of them must be from this state. */
export const replaceSentences = (state: EditorState, others: Sentence[], at: Sentence, content: Fragment): Transaction | null =>
  place(state, [...others, at], [content], { blockId: at.blockId, index: at.index });

/** Index of the top-level block that is, or contains, the block with this id. */
function topIndex(doc: Node, id: string): number {
  const found = findBlock(doc, id);
  return found ? doc.resolve(found.pos).index(0) : -1;
}

function replaceBlocks(state: EditorState, next: Node[], caretAt: Node | null): Transaction | null {
  const { doc } = state;
  const old: Node[] = [];
  doc.forEach((n) => old.push(n));
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  let tail = 0;
  while (tail < old.length - start && tail < next.length - start && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  const size = (nodes: Node[]) => nodes.reduce((sum, n) => sum + n.nodeSize, 0);

  const tr = coreTr(state);
  tr.replaceWith(size(old.slice(0, start)), size(old.slice(0, old.length - tail)), next.slice(start, next.length - tail));
  if (caretAt) tr.setSelection(TextSelection.near(tr.doc.resolve(size(next.slice(0, next.indexOf(caretAt))) + 1)));
  return changed(tr);
}

function children(doc: Node): Node[] {
  return Array.from({ length: doc.childCount }, (_, i) => doc.child(i));
}

/** Moves top-level blocks, in document order, beside another. An id inside a list or quote stands for the whole list or quote. */
export function moveBlocks(state: EditorState, ids: string[], target: BlockTarget): Transaction | null {
  const nodes = children(state.doc);
  const moving = new Set(ids.map((id) => topIndex(state.doc, id)).filter((i) => i >= 0));
  const anchor = topIndex(state.doc, target.blockId);
  if (!moving.size || anchor < 0) return null;
  const at = target.side === 'before' ? anchor : anchor + 1;
  const stay = (_: Node, i: number) => !moving.has(i);
  const moved = nodes.filter((_, i) => moving.has(i));
  return replaceBlocks(state, [...nodes.slice(0, at).filter(stay), ...moved, ...nodes.filter((n, i) => i >= at && stay(n, i))], moved[0]);
}

export function removeBlocks(state: EditorState, ids: string[]): Transaction | null {
  const removing = new Set(ids.map((id) => topIndex(state.doc, id)).filter((i) => i >= 0));
  if (!removing.size) return null;
  const left = children(state.doc).filter((_, i) => !removing.has(i));
  return replaceBlocks(state, left.length ? left : [state.schema.nodes.paragraph.create({ id: newId() })], null);
}

/** Inserts top-level blocks beside another, or at the end. */
export function insertBlocks(state: EditorState, blocks: Node[], target: BlockTarget | null): Transaction | null {
  if (!blocks.length) return null;
  const nodes = children(state.doc);
  const anchor = target ? topIndex(state.doc, target.blockId) : nodes.length - 1;
  if (anchor < 0) return null;
  nodes.splice(target?.side === 'before' ? anchor : anchor + 1, 0, ...blocks);
  return replaceBlocks(state, nodes, blocks[0]);
}
