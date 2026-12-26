import { expect, it } from 'vitest';
import { p, stateOf, topic } from '../../core/__tests__/helpers';
import { setTopic, type TopicInfo } from '../../core/outline';
import type { Essay } from '../../db/types';
import { countListed, describe, findListed } from './find';

function essay(id: string, status: Essay['status'], keywords: string[] | undefined, topics: Record<string, Partial<TopicInfo>>): Essay {
  let state = stateOf(p('x', 'Text.'), ...Object.keys(topics).map((name) => topic(name, name)));
  for (const [name, info] of Object.entries(topics)) state = state.apply(setTopic(state, name, info) ?? state.tr);
  return { id, status, keywords, doc: state.doc.toJSON() } as Essay;
}

const essays = [
  essay('a', 'in_progress', ['Rome'], { One: { stage: 'todo', keywords: ['rome', 'maps'] }, Two: { stage: 'done' }, Three: {} }),
  essay('b', 'complete', undefined, { Four: { stage: 'draft', keywords: ['Maps'] } }),
  { id: 'old', status: 'not_started', doc: { type: 'doc', content: [{ type: 'outlineTopic', attrs: { id: 'Old' } }] } } as Partial<Essay> as Essay,
];
const names = (rule: Partial<Parameters<typeof findListed>[0]>) =>
  findListed({ scope: 'all', stages: [], keywords: [], ...rule }, essays).flatMap((f) => [...(f.whole ? [f.essay.id] : []), ...f.sections.map((s) => s.topicId)]);

it('finds essays and sections that still need work', () => {
  expect(names({ stages: ['todo', 'draft'] })).toEqual(['a', 'One', 'Four', 'old']);
  expect(names({ stages: ['todo', 'draft'], scope: 'sections' })).toEqual(['One', 'Four']);
  expect(names({ stages: ['done'], scope: 'essays' })).toEqual(['b']);
});

it('needs every keyword, in capitals or not', () => {
  expect(names({ keywords: ['maps'] })).toEqual(['One', 'Four']);
  expect(names({ keywords: ['ROME', 'Maps'] })).toEqual(['One']);
  expect(names({ keywords: ['rome'], stages: ['draft'] })).toEqual(['a']);
  expect(names({})).toEqual(['a', 'One', 'Two', 'Three', 'b', 'Four', 'old', 'Old']);
});

it('says what a list holds', () => {
  expect(describe({ scope: 'all', stages: ['todo', 'draft'], keywords: ['Rome'] })).toBe('Essays and sections with the status To do or Draft and with the keyword Rome.');
  expect(describe({ scope: 'essays', stages: [], keywords: [] })).toBe('Essays.');
  expect(countListed(findListed({ scope: 'all', stages: ['todo', 'draft'], keywords: [] }, essays))).toBe('2 essays and 2 sections');
});
