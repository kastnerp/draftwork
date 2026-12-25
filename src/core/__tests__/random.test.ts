import { undo } from '@tiptap/pm/history';
import { Mark, type Node } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { expect, it, vi } from 'vitest';
import type { Op } from '../blocks';
import { getSections, moveSection } from '../outline';
import { moveBlocks, moveSentences, type SentenceTarget } from '../moves';
import { selectVariant, variantsOf } from '../rewrites';
import { sentenceBlocks } from '../sentences';
import { bold, br, cite, comment, h, ids, li, note, p, quote, random, review, rewrite, rewrites, stateOf, t, topic, ul, undoAll } from './helpers';

// Seconds of pure computation each, which a busy machine can stretch past the default of 5 s.
vi.setConfig({ testTimeout: 60_000 });

type Random = ReturnType<typeof random>;
const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);

/** A document where every sentence is different, using every kind of block, mark and atom. */
function randomDoc(r: Random, tidy: boolean): Node[] {
  let n = 0;
  const sentence = (): Node[] => {
    const id = n++;
    const end = tidy ? r.pick(['.', '!', '?', '.”', '…”.']) : r.pick(['.', '', ',', ' "', '. "', ' e.g.', ' J.']);
    const text = `S${id}${r.chance(0.3) ? ' “quoted' : ''} word${id}${end}`;
    const open = text.includes('“') && !text.includes('”') && tidy ? '“'.length : 0;
    const body = open ? text.replace('“', '') : text;
    const marks = [
      ...(r.chance(0.25) ? [rewrite(`r${id}`, [body, `Alternative ${id}. With two.`, ''])] : []),
      ...(r.chance(0.2) ? [comment(`c${id}`)] : []),
      ...(r.chance(0.1) ? [review] : []),
    ];
    const nodes = [t(body, ...marks)];
    if (r.chance(0.15)) nodes.unshift(t(`B${id} `, ...marks, bold));
    if (r.chance(0.15)) nodes.push(r.pick([cite(`ref${id}`), note(`note ${id}`)]).mark(Mark.setFrom(marks)));
    return nodes;
  };
  const para = () => {
    const nodes: Node[] = [];
    const count = 1 + r.int(5);
    for (let i = 0; i < count; i++) nodes.push(...(i ? [r.chance(0.1) ? br() : t(' ')] : []), ...sentence());
    return p(`p${n}`, ...nodes);
  };
  const block = (): Node => {
    const kind = r.int(12);
    if (kind === 0) return topic(`t${n}-${n++}`, `Topic ${n}`);
    if (kind === 1) return h(`h${n++}`, `Heading ${n}`);
    if (kind === 2) return quote(`q${n++}`, para(), para());
    if (kind === 3) {
      const nested = r.chance(0.4) ? [ul(`v${n++}`, li(`j${n++}`, para()))] : [];
      return ul(`u${n++}`, li(`i${n++}`, para(), ...nested), li(`i${n++}`, para()));
    }
    return para();
  };
  return Array.from({ length: 3 + r.int(7) }, block);
}

function randomMove(r: Random, state: EditorState): Op {
  const blocks = sentenceBlocks(state.doc);
  const kind = r.int(6);
  if (kind === 0) {
    const all = Array.from({ length: state.doc.childCount }, (_, i) => state.doc.child(i).attrs.id as string);
    const target = { blockId: r.pick(all), side: r.pick(['before', 'after'] as const) };
    const some = all.filter(() => r.chance(0.3));
    return (s) => moveBlocks(s, some, target);
  }
  if (kind === 1) {
    const topics = getSections(state.doc).flatMap((s) => s.topicId ?? []);
    if (topics.length) {
      const [from, before] = [r.pick(topics), r.pick([...topics, null])];
      return (s) => moveSection(s, from, before);
    }
  }
  const sentences = blocks.filter((b) => b.type === 'paragraph').flatMap((b) => b.sentences);
  const chosen = r.chance(0.5) ? [r.pick(sentences)] : sentences.filter(() => r.chance(0.2));
  const to = r.pick(blocks);
  const target: SentenceTarget = r.chance(0.3)
    ? { blockId: to.id, newParagraph: r.pick(['before', 'after'] as const) }
    : { blockId: to.id, index: r.int(to.sentences.length + 1) };
  return (s) => moveSentences(s, chosen, target);
}

const sentenceSet = (state: EditorState) =>
  sentenceBlocks(state.doc).flatMap((b) => b.sentences.map((s) => JSON.stringify(s.content))).sort();

/** Every character that is not space, every atom and every mark, whatever sentence it now belongs to. */
function pieces(state: EditorState): string[] {
  const all: string[] = [];
  state.doc.descendants((node) => {
    if (!node.isInline || node.type.name === 'hardBreak') return;
    const marks = JSON.stringify(node.marks);
    if (node.isText) for (const word of node.text!.split(/\s+/)) word && all.push(word + marks);
    else all.push(JSON.stringify(node));
  });
  return all.sort();
}

function expectSound(state: EditorState): void {
  state.doc.check();
  const all = ids(state);
  expect(all).not.toContain(null);
  expect(new Set(all).size).toBe(all.length);
  const runs = rewrites(state).map((x) => x.id);
  expect(new Set(runs).size).toBe(runs.length);
}

it('never loses, duplicates or changes a sentence in random moves', () => {
  let applied = 0;
  for (const seed of SEEDS) {
    const r = random(seed);
    const start = stateOf(...randomDoc(r, true), p('last', 'Final sentence.'));
    const before = sentenceSet(start);
    let state = start;
    for (let i = 0; i < 40; i++) {
      const tr = randomMove(r, state)(state);
      if (!tr) continue;
      applied++;
      state = state.apply(tr);
      expect(sentenceSet(state), `seed ${seed}, move ${i}`).toEqual(before);
      expectSound(state);
      for (const { node, sentences, pos } of sentenceBlocks(state.doc)) {
        const text = node.textBetween(0, node.content.size, '', (n) => (n.type.name === 'hardBreak' ? '\n' : '*'));
        expect(text, `seed ${seed}, move ${i}`).not.toMatch(/^\s|\s$|\s\s/);
        // Only the first paragraph of a list item with a nested list may stay behind empty.
        if (!sentences.length) expect(state.doc.resolve(pos).parent.type.name).toBe('listItem');
      }
    }
    expect(undoAll(state, undo).doc.eq(start.doc)).toBe(true);
  }
  expect(applied).toBeGreaterThan(SEEDS.length * 20);
});

it('keeps every word, mark and note when sentences have no clear end', () => {
  for (const seed of SEEDS) {
    const r = random(seed);
    const start = stateOf(...randomDoc(r, false), p('last', 'Final sentence.'));
    const before = pieces(start);
    let state = start;
    for (let i = 0; i < 40; i++) {
      const tr = randomMove(r, state)(state);
      if (tr) state = state.apply(tr);
      expect(pieces(state), `seed ${seed}, move ${i}`).toEqual(before);
      expectSound(state);
    }
  }
});

it('keeps the full set of variants through random swaps and moves', () => {
  for (const seed of SEEDS) {
    const r = random(seed);
    let state = stateOf(...randomDoc(r, true), p('last', 'Final sentence.'));
    const all = () =>
      sentenceBlocks(state.doc).flatMap((b) => b.sentences).filter((s) => s.rewrite)
        .map((s) => s.rewrite!.id + JSON.stringify(variantsOf(s))).sort();
    const before = all();
    for (let i = 0; i < 30; i++) {
      const rewritten = sentenceBlocks(state.doc).flatMap((b) => b.sentences).filter((s) => s.rewrite);
      const tr =
        r.chance(0.5) && rewritten.length
          ? selectVariant(state, r.pick(rewritten), r.int(3))
          : randomMove(r, state)(state);
      if (tr) state = state.apply(tr);
      expect(all(), `seed ${seed}, step ${i}`).toEqual(before);
    }
  }
});

it('repairs marks after random typing without ever touching the text or dropping variants', () => {
  for (const seed of SEEDS) {
    const r = random(seed);
    let state = stateOf(...randomDoc(r, true), p('last', 'Final sentence.'));
    const lineages = (s: EditorState) => new Map(rewrites(s).map((x) => [x.id.split('~')[0], x.text.length]));
    for (let i = 0; i < 60; i++) {
      const spots = sentenceBlocks(state.doc);
      const { pos, node } = r.pick(spots);
      const from = pos + 1 + r.int(node.content.size + 1);
      const to = Math.min(from + r.int(12), pos + 1 + node.content.size);
      const tr = state.tr.setSelection(TextSelection.create(state.doc, from));
      const kind = r.int(5);
      if (kind === 0) tr.insertText(r.pick(['x', ' ', '.', '. ', ' New one. ', '!']));
      else if (kind === 1) tr.delete(from, to);
      else if (kind === 2) tr.split(from);
      else if (kind === 3) tr.insertText(r.pick(['y', 'Other. Text']), from, to);
      else if (node.type.name === 'paragraph' && state.doc.resolve(pos).nodeBefore?.type.name === 'paragraph') tr.join(pos);

      const had = lineages(state);
      state = state.apply(tr);
      expect(state.doc.textContent, `seed ${seed}, step ${i}`).toBe(tr.doc.textContent);
      expect(state.doc.childCount).toBe(tr.doc.childCount);
      expectSound(state);
      for (const [id, length] of had) {
        // A passage may only go when the edit deleted all of it.
        if (!lineages(state).has(id)) expect(length, `seed ${seed}, step ${i}, ${id}`).toBeLessThanOrEqual(to - from);
      }
      for (const { text } of rewrites(state)) expect(text).toBe(text.trim());
    }
  }
});
