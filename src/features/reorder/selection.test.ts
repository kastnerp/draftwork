import { expect, it } from 'vitest';
import { pick, type Picked } from './selection';

const order = ['a', 'b', 'c', 'd', 'e'];
const clicks = (...steps: string[]) =>
  steps.reduce<Picked>(
    (now, step) => pick(order, now, step.at(-1)!, { toggle: step.startsWith('+'), range: step.startsWith('^') }),
    { keys: [], anchor: null },
  ).keys;

it('selects one with a plain click and toggles with Cmd or Ctrl', () => {
  expect(clicks('a', 'c')).toEqual(['c']);
  expect(clicks('a', '+c', '+e')).toEqual(['a', 'c', 'e']);
  expect(clicks('a', '+c', '+a')).toEqual(['c']);
});

it('selects everything in between with Shift, in both directions from the same start', () => {
  expect(clicks('b', '^d')).toEqual(['b', 'c', 'd']);
  expect(clicks('b', '^d', '^a')).toEqual(['a', 'b']);
  expect(clicks('a', '+d', '^c')).toEqual(['c', 'd']);
});

it('treats Shift as a plain click when there is no start, or it is gone', () => {
  expect(clicks('^c')).toEqual(['c']);
  expect(pick(order, { keys: ['x'], anchor: 'x' }, 'b', { toggle: false, range: true })).toEqual({ keys: ['b'], anchor: 'b' });
});
