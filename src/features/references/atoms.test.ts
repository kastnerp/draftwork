import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { expect, it } from 'vitest';
import { at, cite, comment, cursor, edit, lines, p, rewrite, rewrites, run, stateOf, t, texts, topic } from '../../core/__tests__/helpers';
import { citedIds, insertAtom, insertCitation, selectedCitation, updateCitation } from './atoms';

const placed = (state: ReturnType<typeof stateOf>) => {
  let pos = -1;
  state.doc.descendants((n, at) => void (n.type.name === 'citation' && pos < 0 && (pos = at)));
  return edit(state, (tr) => tr.setSelection(NodeSelection.create(tr.doc, pos)));
};

it('lists cited works once, in order of appearance', () => {
  expect(citedIds(stateOf(p('a', cite('x', 'y')), p('b', cite('z'), cite('x'))).doc)).toEqual(['x', 'y', 'z']);
});

it('adds a space in front of a citation only where one is missing', () => {
  const into = (text: string, offset: number) => {
    const state = stateOf(p('a', text));
    return lines(run(cursor(state, at(state, 'a', offset)), insertCitation(['x'], '3')))[0];
  };
  expect(into('One two.', 7)).toBe('One two *.');
  expect(into('One two.', 4)).toBe('One *two.');
  expect(into('One (two).', 5)).toBe('One (*two).');
  expect(into('One.', 0)).toBe('*One.');
});

it('refuses an outline topic, and goes behind selected text instead of replacing it', () => {
  const state = stateOf(topic('t', 'Plan'), p('a', 'Text.'));
  expect(insertCitation(['x'], '')(cursor(state, at(state, 't', 2)))).toBeNull();
  const selected = edit(stateOf(p('a', 'Two words.')), (tr) => tr.setSelection(TextSelection.create(tr.doc, 1, 4)));
  expect(lines(run(selected, insertCitation(['x'], '')))).toEqual(['Two * words.']);
});

it('becomes part of a rewritten sentence without splitting it or losing variants', () => {
  const state = stateOf(p('a', 'One. ', t('Two is here.', rewrite('r', ['Two is here.', 'Second.']), comment('c')), ' Three.'));
  const next = run(cursor(state, at(state, 'a', 16)), (s) => insertAtom(s, s.schema.nodes.footnote.create({ text: 'n' })));
  expect(rewrites(next)).toMatchObject([{ id: 'r', text: 'Two is here*.' }]);
  expect(rewrites(next)[0].variants).toHaveLength(2);
  expect(texts(next)).toEqual([['One.', 'Two is here.', 'Three.']]);
});

it('changes the selected citation, keeps it selected and removes it with its last source', () => {
  const state = placed(stateOf(p('a', 'See ', cite('x'), '.')));
  const next = run(state, updateCitation({ ...selectedCitation(state)!, refIds: ['x', 'y'], locator: '4' }));
  expect(selectedCitation(next)).toEqual({ pos: 5, refIds: ['x', 'y'], locator: '4' });
  expect(lines(run(next, updateCitation({ ...selectedCitation(next)!, refIds: [] })))).toEqual(['See .']);
  expect(updateCitation({ pos: 1, refIds: ['x'], locator: '' })(next)).toBeNull();
});
