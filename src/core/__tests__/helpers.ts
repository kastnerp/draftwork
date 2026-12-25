import type { Node } from '@tiptap/pm/model';
import { history } from '@tiptap/pm/history';
import { EditorState, Plugin, TextSelection, type Transaction } from '@tiptap/pm/state';
import { schema } from '../../editor/schema';
import { findBlock, type Op } from '../blocks';
import { repair } from '../integrity';
import { rewriteRuns, sentenceBlocks, type RewriteAttrs, type Sentence } from '../sentences';

const { nodes, marks } = schema;

export const t = (text: string, ...applied: ReturnType<typeof marks.bold.create>[]) => schema.text(text, applied);
export const br = () => nodes.hardBreak.create();
export const cite = (...refIds: string[]) => nodes.citation.create({ refIds });
export const note = (text: string) => nodes.footnote.create({ text });
export const bold = marks.bold.create();
export const comment = (id: string) => marks.comment.create({ id });
export const review = marks.review.create();
export const rewrite = (id: string, variants: string[], selected = 0) =>
  marks.rewrite.create({ id, variants: variants.map((text) => (text ? [{ type: 'text', text }] : [])), selected });

type Inline = string | Node;
const inline = (parts: Inline[]) => parts.map((p) => (typeof p === 'string' ? t(p) : p));

export const p = (id: string, ...parts: Inline[]) => nodes.paragraph.create({ id }, inline(parts));
export const h = (id: string, text: string) => nodes.heading.create({ id, level: 2 }, t(text));
export const topic = (id: string, title = '') => nodes.outlineTopic.create({ id }, title ? t(title) : null);
export const li = (id: string, ...content: Node[]) => nodes.listItem.create({ id }, content);
export const ul = (id: string, ...items: Node[]) => nodes.bulletList.create({ id }, items);
export const image = (id: string, caption = '', imageId = `file-${id}`) => nodes.image.create({ id, imageId, caption });
export const quote = (id: string, ...content: Node[]) => nodes.blockquote.create({ id }, content);

export function stateOf(...content: Node[]): EditorState {
  const doc = nodes.doc.create(null, content);
  doc.check();
  return EditorState.create({ doc, plugins: [history(), new Plugin({ appendTransaction: repair })] });
}

export function run(state: EditorState, op: Op): EditorState {
  const tr = op(state);
  if (!tr) throw new Error('operation refused');
  return state.apply(tr);
}

export const edit = (state: EditorState, change: (tr: Transaction) => Transaction) => state.apply(change(state.tr));

export function undoAll(state: EditorState, undo: (s: EditorState, d: (tr: Transaction) => void) => boolean): EditorState {
  while (undo(state, (tr) => (state = state.apply(tr))));
  return state;
}

/** Position inside a block, counted in characters from its start. */
export const at = (state: EditorState, id: string, offset: number) => findBlock(state.doc, id)!.pos + 1 + offset;

export const cursor = (state: EditorState, pos: number) => edit(state, (tr) => tr.setSelection(TextSelection.create(tr.doc, pos)));

/** Types like a person: one transaction per character, taking the marks the cursor would take. */
export function type(state: EditorState, text: string): EditorState {
  for (const char of text) state = state.apply(state.tr.insertText(char));
  return state;
}

export function backspace(state: EditorState, times = 1): EditorState {
  for (let i = 0; i < times; i++) {
    const { from, empty, $from } = state.selection;
    state = edit(state, (tr) =>
      !empty ? tr.deleteSelection() : $from.parentOffset === 0 ? tr.join($from.before()) : tr.delete(from - 1, from),
    );
  }
  return state;
}

export const texts = (state: EditorState) => sentenceBlocks(state.doc).map((b) => b.sentences.map((s) => s.text));
export const lines = (state: EditorState) => sentenceBlocks(state.doc).map((b) => b.node.textBetween(0, b.node.content.size, '', '*'));
export const ids = (state: EditorState) => {
  const all: string[] = [];
  state.doc.descendants((n) => void ('id' in n.attrs && !n.isInline && all.push(n.attrs.id)));
  return all;
};

export function sentence(state: EditorState, text: string): Sentence {
  const hit = sentenceBlocks(state.doc).flatMap((b) => b.sentences).find((s) => s.text === text);
  if (!hit) throw new Error(`no sentence "${text}" in ${JSON.stringify(texts(state))}`);
  return hit;
}

/** Every rewrite stretch, with the text it covers. */
export function rewrites(state: EditorState) {
  const all: { id: string; text: string; variants: RewriteAttrs['variants']; selected: number }[] = [];
  state.doc.descendants((node) => {
    if (node.isTextblock) {
      for (const r of rewriteRuns(node)) {
        all.push({ ...(r.mark.attrs as RewriteAttrs), text: node.textBetween(r.from, r.to, '', '*') });
      }
    }
  });
  return all;
}

/** Small seeded generator, so a failing random test can be repeated. */
export function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return { int, chance: (p: number) => next() < p, pick: <T>(list: readonly T[]): T => list[int(list.length)] };
}
