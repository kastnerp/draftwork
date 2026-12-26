import { describe, expect, test } from 'vitest';
import { readability } from '../readability';
import { cite, h, p, rewrite, stateOf, t, topic } from './helpers';

const check = (text: string, target = 9) => readability(stateOf(p('a', text)).doc, target);
const wording = (text: string) => check(text, 99).issues.map((i) => `${i.note}: ${i.text}`);
const LONG =
  'The institutional arrangements governing international environmental cooperation demonstrate considerable variation across jurisdictions, administrative traditions and political circumstances.';

describe('grade', () => {
  test('is the Automated Readability Index', () => {
    // 6 words, 17 letters, 1 sentence: 4.71 * 17/6 + 0.5 * 6 - 21.43 is below 1.
    expect(check('The cat sat on the mat.').grade).toBe(1);
    // 17 words, 174 letters, 1 sentence: 4.71 * 174/17 + 0.5 * 17 - 21.43 = 35.28.
    expect(check(LONG).grade).toBe(35);
  });

  test('leaves out headings, topics and citations, and has none without words', () => {
    expect(readability(stateOf(topic('t', LONG), h('h', LONG), p('a')).doc, 9)).toEqual({ grade: null, issues: [] });
    const plain = check('Cities are warm at night. Trees cool them.').grade;
    expect(readability(stateOf(p('a', 'Cities are warm at night', cite('r'), '. Trees cool them.')).doc, 9).grade).toBe(plain);
  });
});

describe('hard sentences', () => {
  const kinds = (text: string, target: number) => check(text, target).issues.map((i) => i.kind).filter((k) => k !== 'weak' && k !== 'simpler');

  test('depend on the target', () => {
    expect(kinds(LONG, 9)).toEqual(['veryHard']);
    expect(kinds(LONG, 31)).toEqual(['hard']);
    expect(kinds(LONG, 35)).toEqual([]);
  });

  test('are never short', () => expect(kinds('Institutional arrangements demonstrate considerable jurisdictional variation.', 6)).toEqual([]));

  test('are judged one by one inside a rewritten passage', () => {
    const short = 'We walked to the shop and then we came home. '.repeat(6).trim();
    const doc = stateOf(p('a', t(short, rewrite('r', [short, 'x'])))).doc;
    expect(readability(doc, 6).issues).toEqual([]);
  });
});

describe('wording', () => {
  test('finds passive voice, also with words in between', () => {
    expect(wording('The bridge was built here. It has been carefully restored. It wasn’t painted.')).toEqual([
      'Passive voice: was built',
      'Passive voice: been carefully restored',
      'Adverb: carefully',
      'Passive voice: wasn’t painted',
    ]);
    expect(wording('She was tired. The door is red. It is based on trust. We are in need. He is used to it.')).toEqual([]);
  });

  test('finds adverbs but not other words in -ly', () => {
    expect(wording('He quickly told the family. Only early, friendly replies count. We met Carly in Italy. A newly-built house.')).toEqual(['Adverb: quickly']);
    expect(wording('Quickly, he left.')).toEqual(['Adverb: Quickly']);
  });

  test('finds qualifiers but not the same words in another role', () => {
    expect(wording('I think it kind of works. Perhaps.')).toEqual(['Qualifier: I think', 'Qualifier: kind of', 'Qualifier: Perhaps']);
    expect(wording('This kind of house costs more rather than less. A just city is a purchase.')).toEqual([]);
  });

  test('offers simpler wording, keeps the capital and does not flag the word twice', () => {
    const { issues } = check('In order to win, utilize it. Subsequently rest.');
    expect(issues.map((i) => [i.text, i.fix])).toEqual([
      ['In order to', 'To'],
      ['utilize', 'use'],
      ['Subsequently', 'Later'],
    ]);
  });

  test('gives document positions, also after a citation', () => {
    const { doc } = stateOf(p('a', 'First.'), p('b', 'See', cite('r'), ' and utilize it.'));
    const [issue] = readability(doc, 9).issues;
    expect(doc.textBetween(issue.from, issue.to)).toBe('utilize');
  });
});
