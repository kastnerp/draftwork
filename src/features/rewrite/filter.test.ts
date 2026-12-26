import { expect, it } from 'vitest';
import { p, review, rewrite, stateOf, t } from '../../core/__tests__/helpers';
import { sentenceBlocks } from '../../core/sentences';
import { filterBlocks, stepFrom } from './filter';

const blocks = sentenceBlocks(stateOf(
  p('a', 'One. ', t('Two.', rewrite('r', ['Two.', 'Second.']))),
  p('b'),
  p('c', t('Three.', review), ' Four.'),
).doc);
const texts = (filter: Parameters<typeof filterBlocks>[1]) => filterBlocks(blocks, filter).map((b) => b.sentences.map((s) => s.text));

it('lists sentences by paragraph and drops paragraphs without a match', () => {
  expect(texts('all')).toEqual([['One.', 'Two.'], ['Three.', 'Four.']]);
  expect(texts('rewritten')).toEqual([['Two.']]);
  expect(texts('review')).toEqual([['Three.']]);
});

it('steps through what is listed, also from a sentence that is not', () => {
  const [one, two, three, four] = blocks.flatMap((b) => b.sentences);
  expect(stepFrom([one, two, three, four], one.from, 1)).toBe(two);
  expect(stepFrom([one, four], two.from, 1)).toBe(four);
  expect(stepFrom([one, four], two.from, -1)).toBe(one);
  expect(stepFrom([one, two], one.from, -1)).toBeUndefined();
});
