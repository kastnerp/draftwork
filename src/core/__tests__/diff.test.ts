import { undo } from '@tiptap/pm/history';
import { expect, it } from 'vitest';
import { replaceDifference } from '../diff';
import { at, cursor, h, li, p, random, rewrite, stateOf, t, topic, type, ul } from './helpers';

const blocks = [
  p('a', 'One. Two.'),
  p('b', t('One.', rewrite('r', ['One.', 'Uno.'])), ' Two.'),
  p('c', 'One. One. Two.'),
  p('d'),
  h('e', 'One.'),
  topic('f', 'One.'),
  ul('g', li('g1', p('g2', 'One.')), li('g3', p('g4', 'One.'))),
  ul('h', li('h1', p('h2', 'One.'), ul('h3', li('h4', p('h5', 'One.'))))),
];

it('gives exactly the other document', () => {
  for (let seed = 0; seed < 500; seed++) {
    const { int, pick } = random(seed);
    const make = () => stateOf(...Array.from({ length: 1 + int(4) }, () => pick(blocks)));
    const [from, to] = [make(), make()];
    expect(replaceDifference(from.tr, to.doc).doc.eq(to.doc), `seed ${seed}`).toBe(true);
  }
});

it('keeps the cursor and what can be undone', () => {
  let state = stateOf(p('a', 'Mine'), p('b', 'Theirs'));
  state = type(cursor(state, at(state, 'a', 4)), ' new');
  const next = stateOf(p('a', 'Mine new'), p('b', 'Theirs too'), p('c', 'More')).doc;
  state = state.apply(replaceDifference(state.tr.setMeta('addToHistory', false), next));
  expect(state.selection.head).toBe(at(state, 'a', 8));
  undo(state, (tr) => (state = state.apply(tr)));
  expect(state.doc.textContent).toBe('MineTheirs tooMore');
});
