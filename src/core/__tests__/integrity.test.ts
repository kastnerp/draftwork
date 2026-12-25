import { undo } from '@tiptap/pm/history';
import { Slice } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { newId } from '../id';
import { addVariant, selectVariant, variantsOf } from '../rewrites';
import { at, backspace, cursor, edit, h, ids, li, lines, p, rewrite, rewrites, run, sentence, stateOf, t, type, ul, undoAll } from './helpers';

const VARIANTS = ['Two is here.', 'Second.'];
/** "One. Two is here. Three." with two variants of the middle sentence. */
const doc = () => stateOf(p('a', 'One. ', t('Two is here.', rewrite('r', VARIANTS)), ' Three.'), p('b', 'B1.'));
const START = 5;
const END = 17;
const typeAt = (offset: number, text: string, state = doc()) => type(cursor(state, at(state, 'a', offset)), text);
const passage = (state: ReturnType<typeof doc>) => rewrites(state).map((r) => r.text);
const select = (state: ReturnType<typeof doc>, from: number, to: number) =>
  edit(state, (tr) => tr.setSelection(TextSelection.create(tr.doc, at(state, 'a', from), at(state, 'a', to))));
const splitAt = (state: ReturnType<typeof doc>, offset: number) => {
  const pos = at(state, 'a', offset);
  return edit(state, (tr) => tr.split(pos).setSelection(TextSelection.create(tr.doc, pos + 2)));
};

describe('block ids', () => {
  it('gives the new half of a split paragraph its own id', () => {
    const state = splitAt(doc(), 4);
    expect(ids(state)[0]).toBe('a');
    expect(new Set(ids(state)).size).toBe(3);
  });

  it('leaves the id with the text when splitting at the very start', () => {
    const state = splitAt(doc(), 0);
    expect(lines(state)[0]).toBe('');
    expect(ids(state)[1]).toBe('a');
  });

  it('lets the original keep its id when a copy is pasted above or below it', () => {
    for (const pos of [0, doc().doc.firstChild!.nodeSize]) {
      const state = edit(doc(), (tr) => tr.insert(pos, tr.doc.firstChild!));
      expect(ids(state).indexOf('a')).toBe(pos === 0 ? 1 : 0);
      expect(new Set(ids(state)).size).toBe(3);
    }
  });

  it('covers nested blocks and blocks that arrive without an id', () => {
    const list = ul('u', li('i', p('x', 'X.')));
    const state = edit(stateOf(list), (tr) => tr.insert(0, [list, h('u', 'Same id'), tr.doc.type.schema.nodes.paragraph.create()]));
    expect(ids(state)).not.toContain(null);
    expect(new Set(ids(state)).size).toBe(ids(state).length);
  });
});

describe('typing around a rewritten sentence', () => {
  it('follows edits inside it', () => {
    const state = typeAt(START + 3, ' really');
    expect(passage(state)).toEqual(['Two really is here.']);
    expect(variantsOf(sentence(state, 'Two really is here.'))[0]).toEqual([{ type: 'text', text: 'Two really is here.' }]);
  });

  it('keeps the edit when switching away and back', () => {
    let state = typeAt(START + 3, ' really');
    state = run(state, (s) => selectVariant(s, sentence(s, 'Two really is here.'), 1));
    state = run(state, (s) => selectVariant(s, sentence(s, 'Second.'), 0));
    expect(lines(state)[0]).toBe('One. Two really is here. Three.');
  });

  it('follows a new ending typed after deleting the full stop', () => {
    let state = backspace(cursor(doc(), at(doc(), 'a', END)));
    state = type(state, ' and there!');
    expect(passage(state)).toEqual(['Two is here and there!']);
    expect(lines(state)[0]).toBe('One. Two is here and there! Three.');
  });

  it('follows words typed at its start', () => {
    expect(passage(typeAt(START, 'Well, '))).toEqual(['Well, Two is here.']);
  });

  it('does not take in a new sentence typed after it', () => {
    const state = typeAt(END, ' New one.');
    expect(passage(state)).toEqual(['Two is here.']);
    expect(lines(state)[0]).toBe('One. Two is here. New one. Three.');
  });

  it('does not take in a new sentence typed before it, from either side of the space', () => {
    expect(passage(typeAt(START, 'New one. '))).toEqual(['Two is here.']);
    expect(passage(typeAt(START - 1, ' New one.'))).toEqual(['Two is here.']);
  });

  it('does not take in the next sentence when the full stop goes', () => {
    let state = backspace(cursor(doc(), at(doc(), 'a', END)));
    expect(passage(state)).toEqual(['Two is here']);
    state = type(state, '!');
    expect(passage(state)).toEqual(['Two is here!']);
  });

  it('stays one passage when a full stop is typed in the middle', () => {
    expect(passage(typeAt(START + 6, '. Then it'))).toEqual(['Two is. Then it here.']);
  });

  it('stays one passage when unmarked text is pasted into it', () => {
    const state = edit(doc(), (tr) => tr.insert(at(doc(), 'a', START + 3), t(' (yes)')));
    expect(rewrites(state)).toHaveLength(1);
    expect(passage(state)).toEqual(['Two (yes) is here.']);
  });

  it('keeps the variants when the sentence is typed over', () => {
    const state = type(select(doc(), START, END), 'New text.');
    expect(rewrites(state)).toMatchObject([{ id: 'r', text: 'New text.' }]);
    expect(variantsOf(sentence(state, 'New text.'))[1]).toEqual([{ type: 'text', text: 'Second.' }]);
  });

  it('keeps the variants when the sentence is deleted letter by letter and typed again', () => {
    let state = backspace(cursor(doc(), at(doc(), 'a', END)), 'Two is here.'.length);
    expect(lines(state)[0]).toBe('One.  Three.');
    state = type(state, 'Again.');
    expect(rewrites(state)).toMatchObject([{ id: 'r', text: 'Again.' }]);
  });
});

describe('splitting and merging', () => {
  it('keeps the variants on both halves of a split sentence', () => {
    const state = splitAt(doc(), START + 6);
    expect(passage(state)).toEqual(['Two is', 'here.']);
    expect(new Set(rewrites(state).map((r) => r.id)).size).toBe(2);
    expect(rewrites(state).every((r) => r.variants.length === 2)).toBe(true);
  });

  it('is whole again after Enter and Backspace', () => {
    const state = backspace(splitAt(doc(), START + 6));
    expect(state.doc.textContent).toBe(doc().doc.textContent);
    expect(rewrites(state)).toMatchObject([{ id: 'r', text: 'Two is here.' }]);
  });

  it('keeps both sets of variants when two rewritten sentences are joined', () => {
    let state = stateOf(p('a', t('One here.', rewrite('x', ['One here.', 'x2'])), ' ', t('Two there.', rewrite('y', ['Two there.', 'y2']))));
    state = type(backspace(cursor(state, at(state, 'a', 9))), ' and');
    expect(rewrites(state)).toMatchObject([
      { id: 'x', text: 'One here and' },
      { id: 'y', text: 'Two there.' },
    ]);
  });

  it('gives a pasted copy its own id and leaves the original alone', () => {
    const state = edit(doc(), (tr) => {
      const slice = tr.doc.slice(at(doc(), 'a', START), at(doc(), 'a', END));
      return tr.replace(at(doc(), 'b', 0), at(doc(), 'b', 0), new Slice(slice.content, 0, 0));
    });
    const [original, copy] = rewrites(state);
    expect(original.id).toBe('r');
    expect(copy.id).not.toContain('r~');
    expect(copy.variants).toEqual(original.variants);
  });

  it('does not join a copy pasted right behind the original, now or later', () => {
    let state = edit(doc(), (tr) => {
      const slice = tr.doc.slice(at(doc(), 'a', START), at(doc(), 'a', END));
      return tr.insert(at(doc(), 'a', END), [t(' '), slice.content.firstChild!]);
    });
    state = type(cursor(state, at(state, 'b', 3)), ' More.');
    expect(passage(state)).toEqual(['Two is here.', 'Two is here.']);
  });
});

it('undoes a repaired edit in one go', () => {
  const start = run(doc(), (s) => addVariant(s, sentence(s, 'One.'), true));
  const state = splitAt(typeAt(START, 'Well, ', start), 8);
  expect(undoAll(state, undo).doc.eq(doc().doc)).toBe(true);
});

it('makes unique ids', () => expect(newId()).not.toBe(newId()));
