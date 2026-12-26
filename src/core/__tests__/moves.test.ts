import { undo } from '@tiptap/pm/history';
import { describe, expect, it } from 'vitest';
import { insertSentences, moveBlocks, moveSentences, removeBlocks, removeSentences, type SentenceTarget } from '../moves';
import { sentenceBlocks } from '../sentences';
import { bold, br, cite, comment, h, ids, li, lines, note, p, quote, review, rewrite, run, sentence, stateOf, t, topic, ul, undoAll } from './helpers';

const base = () => stateOf(p('a', 'A1. A2. A3.'), p('b', 'B1. B2.'), p('c', 'C1.'));
const move = (state: ReturnType<typeof base>, names: string[], target: SentenceTarget) =>
  run(state, (s) => moveSentences(s, names.map((n) => sentence(s, n)), target));

describe('moveSentences', () => {
  it('moves within a paragraph, counting the index before the move', () => {
    expect(lines(move(base(), ['A1.'], { blockId: 'a', index: 3 }))[0]).toBe('A2. A3. A1.');
    expect(lines(move(base(), ['A3.'], { blockId: 'a', index: 0 }))[0]).toBe('A3. A1. A2.');
    expect(lines(move(base(), ['A1.'], { blockId: 'a', index: 2 }))[0]).toBe('A2. A1. A3.');
  });

  it('moves to another paragraph with single spaces', () => {
    expect(lines(move(base(), ['A2.'], { blockId: 'b', index: 1 }))).toEqual(['A1. A3.', 'B1. A2. B2.', 'C1.']);
    expect(lines(move(base(), ['A1.'], { blockId: 'b', index: 0 }))).toEqual(['A2. A3.', 'A1. B1. B2.', 'C1.']);
  });

  it('gathers a multi-selection in document order, whatever order it was picked in', () => {
    expect(lines(move(base(), ['B2.', 'A3.', 'A1.'], { blockId: 'c', index: 0 }))).toEqual(['A2.', 'B1.', 'A1. A3. B2. C1.']);
  });

  it('accepts a target inside the selection', () => {
    expect(lines(move(base(), ['A1.', 'A3.'], { blockId: 'a', index: 1 }))[0]).toBe('A1. A3. A2.');
    expect(moveSentences(base(), [sentence(base(), 'A2.')], { blockId: 'a', index: 1 })).toBeNull();
  });

  it('removes a paragraph it empties', () => {
    const state = move(base(), ['C1.'], { blockId: 'a', index: 0 });
    expect(lines(state)).toEqual(['C1. A1. A2. A3.', 'B1. B2.']);
  });

  it('makes a new paragraph between blocks', () => {
    const state = move(base(), ['A2.', 'B1.'], { blockId: 'b', newParagraph: 'before' });
    expect(lines(state)).toEqual(['A1. A3.', 'A2. B1.', 'B2.', 'C1.']);
    expect(new Set(ids(state)).size).toBe(4);
    expect(lines(move(base(), ['A2.'], { blockId: 'c', newParagraph: 'after' }))).toEqual(['A1. A3.', 'B1. B2.', 'C1.', 'A2.']);
  });

  it('keeps the id of a paragraph that moves as a whole', () => {
    const state = move(base(), ['C1.'], { blockId: 'a', newParagraph: 'before' });
    expect(lines(state)).toEqual(['C1.', 'A1. A2. A3.', 'B1. B2.']);
    expect(ids(state)).toEqual(['c', 'a', 'b']);
  });

  it('handles emptied blocks after blocks that got shorter', () => {
    const state = stateOf(p('a', 'A long first one. A2.'), p('b', 'B1.'), p('c', 'C1.'), p('d', 'D1.'));
    expect(lines(move(state, ['A long first one.', 'B1.', 'C1.'], { blockId: 'd', index: 1 }))).toEqual([
      'A2.',
      'D1. A long first one. B1. C1.',
    ]);
  });

  it('carries variants, comments, review marks, formatting and inline atoms', () => {
    const variants = rewrite('r', ['Two bold', 'Other']);
    const state = stateOf(
      p('a', 'One. ', t('Two ', variants, review), t('bold', variants, review, bold, comment('k')), cite('x').mark([variants]), note('n').mark([variants]), ' Three.'),
      p('b', 'B1.'),
    );
    const before = sentenceBlocks(state.doc)[0].sentences[1];
    const after = sentenceBlocks(move(state, ['Two bold'], { blockId: 'b', index: 1 }).doc)[1].sentences[1];
    expect(after.content.eq(before.content)).toBe(true);
    expect(after.rewrite).toEqual(before.rewrite);
    expect(after.review).toBe(true);
  });

  it('keeps line breaks between the sentences that stay', () => {
    const state = stateOf(p('a', 'One.', br(), 'Two. Three.'), p('b', 'B1.'));
    expect(lines(move(state, ['Three.'], { blockId: 'b', index: 0 }))).toEqual(['One.*Two.', 'Three. B1.']);
    expect(lines(move(state, ['Two.'], { blockId: 'b', index: 0 }))).toEqual(['One.*Three.', 'Two. B1.']);
    expect(lines(move(state, ['One.'], { blockId: 'b', index: 0 }))).toEqual(['Two. Three.', 'One. B1.']);
  });

  it('keeps a line break when sentences leave on both sides of it', () => {
    const state = stateOf(p('a', 'One. Two.', br(), 'Three. Four.'), p('b', 'B1.'));
    expect(lines(move(state, ['One.', 'Four.'], { blockId: 'b', index: 1 }))).toEqual(['Two.*Three.', 'B1. One. Four.']);
  });

  it('works through lists and quotes, removing emptied items', () => {
    const state = () => stateOf(p('a', 'A1.'), ul('u', li('i1', p('l1', 'L1.')), li('i2', p('l2', 'L2.'))), quote('q', p('q1', 'Q1.')));
    const out = move(state(), ['L1.', 'L2.', 'Q1.'], { blockId: 'a', index: 1 });
    expect(out.doc.childCount).toBe(1);
    expect(lines(out)).toEqual(['A1. L1. L2. Q1.']);
    const item = move(state(), ['A1.'], { blockId: 'l2', newParagraph: 'before' });
    expect(item.doc.firstChild!.childCount).toBe(3);
    expect(lines(item)).toEqual(['L1.', 'A1.', 'L2.', 'Q1.']);
  });

  it('leaves an empty paragraph where a nested list needs one', () => {
    const state = stateOf(ul('u', li('i', p('x', 'X1.'), ul('v', li('j', p('y', 'Y1.'))))), p('a', 'A1.'));
    const out = move(state, ['X1.'], { blockId: 'a', newParagraph: 'after' });
    out.doc.check();
    expect(lines(out)).toEqual(['', 'Y1.', 'A1.', 'X1.']);
    expect(new Set(ids(out)).size).toBe(ids(out).length);
  });

  it('fills an empty paragraph', () => {
    expect(lines(move(stateOf(p('a', 'A1. A2.'), p('e')), ['A2.'], { blockId: 'e', index: 0 }))).toEqual(['A1.', 'A2.']);
  });

  it('refuses headings, unknown targets and sentences that changed meanwhile', () => {
    const state = stateOf(h('h', 'Title'), p('a', 'A1. A2.'));
    const a1 = sentence(state, 'A1.');
    expect(moveSentences(state, [a1], { blockId: 'h', index: 0 })).toBeNull();
    expect(moveSentences(state, [sentence(state, 'Title')], { blockId: 'a', index: 0 })).toBeNull();
    expect(moveSentences(state, [a1], { blockId: 'nope', index: 0 })).toBeNull();
    const edited = state.apply(state.tr.insertText('New ', a1.from));
    expect(moveSentences(edited, [a1], { blockId: 'a', index: 2 })).toBeNull();
  });

  it('leaves positions in the sentences that stay where they were', () => {
    const state = stateOf(p('a', '  A1. A2. A3. A4.   '), p('b', 'B1. B2.'));
    const tr = moveSentences(state, [sentence(state, 'A2.')], { blockId: 'b', index: 1 })!;
    for (const name of ['A1.', 'A3.', 'A4.', 'B1.', 'B2.']) {
      const { from, to } = sentence(state, name);
      expect(tr.doc.textBetween(tr.mapping.map(from, 1), tr.mapping.map(to, -1))).toBe(name);
    }
    expect(tr.doc.textBetween(tr.selection.from, tr.selection.from + 3)).toBe('A2.');
    const inside = moveSentences(state, [sentence(state, 'A3.')], { blockId: 'a', index: 1 })!;
    expect(inside.doc.textBetween(inside.selection.from, inside.selection.from + 3)).toBe('A3.');
  });

  it('puts the cursor in the moved sentence and undoes in one step', () => {
    const state = move(base(), ['A1.', 'C1.'], { blockId: 'b', index: 1 });
    expect(state.doc.textBetween(state.selection.from, state.selection.from + 3)).toBe('A1.');
    expect(undoAll(state, undo).doc.eq(base().doc)).toBe(true);
  });
});

describe('removing and inserting', () => {
  it('removes sentences and closes the gap', () => {
    const state = base();
    expect(lines(run(state, (s) => removeSentences(s, [sentence(s, 'A2.'), sentence(s, 'C1.')])))).toEqual(['A1. A3.', 'B1. B2.']);
  });

  it('keeps one empty paragraph when everything goes', () => {
    const state = stateOf(p('a', 'A1.'));
    expect(lines(run(state, (s) => removeSentences(s, [sentence(s, 'A1.')])))).toEqual(['']);
    expect(lines(run(state, (s) => removeBlocks(s, ['a'])))).toEqual(['']);
  });

  it('inserts sentences with correct spacing', () => {
    const content = p('x', 'New.').content;
    expect(lines(run(base(), (s) => insertSentences(s, [content], { blockId: 'a', index: 1 })))[0]).toBe('A1. New. A2. A3.');
  });
});

describe('moveBlocks', () => {
  const doc = () => stateOf(topic('t', 'T'), p('a', 'A.'), ul('u', li('i', p('l', 'L.'))), p('b', 'B.'), p('c', 'C.'));

  it('moves one or many blocks in document order', () => {
    expect(lines(run(doc(), (s) => moveBlocks(s, ['c'], { blockId: 'a', side: 'before' })))).toEqual(['C.', 'A.', 'L.', 'B.']);
    expect(lines(run(doc(), (s) => moveBlocks(s, ['c', 'a'], { blockId: 'b', side: 'after' })))).toEqual(['L.', 'B.', 'A.', 'C.']);
  });

  it('takes a list as a whole and keeps every id', () => {
    const state = run(doc(), (s) => moveBlocks(s, ['l'], { blockId: 'c', side: 'after' }));
    expect(ids(state)).toEqual(['t', 'a', 'b', 'c', 'u', 'i', 'l']);
  });

  it('is null when nothing would change', () => {
    expect(moveBlocks(doc(), ['a'], { blockId: 'a', side: 'after' })).toBeNull();
    expect(moveBlocks(doc(), ['a'], { blockId: 't', side: 'after' })).toBeNull();
    expect(moveBlocks(doc(), ['nope'], { blockId: 'a', side: 'after' })).toBeNull();
  });
});
