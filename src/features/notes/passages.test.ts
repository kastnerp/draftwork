import { undo } from '@tiptap/pm/history';
import { describe, expect, it } from 'vitest';
import { at, cursor, ids, li, lines, p, rewrite, rewrites, run, stateOf, t, texts, topic, ul } from '../../core/__tests__/helpers';
import { selectVariant } from '../../core/rewrites';
import { sentenceBlocks } from '../../core/sentences';
import { insertPassage, locate } from './passages';

describe('locate', () => {
  const { doc } = stateOf(p('a', 'One. Two. Three.'), topic('t', 'Plan'), p('b', 'Four. Five.'));
  const text = (link: Parameters<typeof locate>[1]) => {
    const range = locate(doc, link);
    return range && doc.textBetween(range.from, range.to);
  };

  it('finds the quoted sentences, a moved sentence, or else the block', () => {
    expect(text({ essayId: 'e', anchorId: 'a', quote: 'Two. Three.' })).toBe('Two. Three.');
    expect(text({ essayId: 'e', anchorId: 'a', quote: 'Five.' })).toBe('Five.');
    expect(text({ essayId: 'e', anchorId: 'a', quote: 'Rewritten since.' })).toBe('One. Two. Three.');
    expect(text({ essayId: 'e', anchorId: 't' })).toBe('Plan');
  });

  it('is null when the passage is gone', () => {
    expect(text({ essayId: 'e', anchorId: 'x', quote: 'Gone.' })).toBeNull();
    expect(text({ essayId: 'e' })).toBeNull();
  });
});

describe('insertPassage', () => {
  const body = (...content: Parameters<typeof stateOf>) => stateOf(...content).doc;

  it('puts sentences behind the current one, with their variants, as one undo step', () => {
    const state = stateOf(p('a', 'One. Three.'), p('b', 'Else.'));
    const saved = body(p('b', t('Two.', rewrite('r', ['Two.', 'Zwei.']))));
    const next = run(cursor(state, at(state, 'a', 1)), (s) => insertPassage(s, saved, 'b'));
    expect(lines(next)).toEqual(['One. Two. Three.', 'Else.']);
    expect(rewrites(next)).toMatchObject([{ id: 'r', text: 'Two.' }]);
    let back = next;
    undo(next, (tr) => (back = next.apply(tr)));
    expect(back.doc.eq(state.doc)).toBe(true);
  });

  it('stays apart from the original, and from a second copy', () => {
    const two = t('Two b.', rewrite('r', ['Two b.', 'Zwei.']));
    let state = stateOf(p('a', 'One a. ', two, ' Three c.'));
    for (let i = 0; i < 2; i++) state = run(cursor(state, at(state, 'a', 9)), (s) => insertPassage(s, body(p('a', two)), 'a'));
    expect(texts(state)).toEqual([['One a.', 'Two b.', 'Two b.', 'Two b.', 'Three c.']]);
    expect(new Set(rewrites(state).map((r) => r.id)).size).toBe(3);
    state = run(state, (s) => selectVariant(s, sentenceBlocks(s.doc)[0].sentences[1], 1));
    expect(lines(state)).toEqual(['One a. Zwei. Two b. Two b. Three c.']);
  });

  it('fills an empty paragraph', () => {
    const state = stateOf(p('a'), p('b', 'Else.'));
    expect(lines(run(cursor(state, 1), (s) => insertPassage(s, body(p('b', 'Two.')), 'b')))).toEqual(['Two.', 'Else.']);
  });

  it('puts whole blocks below the current one, also when the cursor is in a list or topic', () => {
    const state = stateOf(ul('u', li('i', p('a', 'Item.'))), topic('t', 'Plan'), p('z', 'End.'));
    const saved = body(topic('s', 'Saved'), p('x', 'Text.'));
    expect(ids(run(cursor(state, at(state, 'a', 0)), (s) => insertPassage(s, saved, 's')))).toEqual(['u', 'i', 'a', 's', 'x', 't', 'z']);
    expect(ids(run(cursor(state, at(state, 't', 0)), (s) => insertPassage(s, body(p('gone', 'P.')), 'gone')))).toEqual(['u', 'i', 'a', 't', 'gone', 'z']);
  });
});
