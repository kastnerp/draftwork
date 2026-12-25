import { describe, expect, it } from 'vitest';
import { compareDocs, type Row } from '../compare';
import { docStats } from '../stats';
import { bold, cite, image, li, note, p, random, stateOf, t, topic, ul } from './helpers';

const doc = (...content: Parameters<typeof stateOf>) => stateOf(...content).doc;
const SIGNS = { same: '', added: '+', removed: '-' };
const show = ({ parts, change, moved, type }: Row) =>
  `${SIGNS[change]}${moved ? '~' : ''}${type === 'paragraph' ? '' : `${type} `}${parts.map((part) => `${SIGNS[part.change]}{${part.tokens.map((t) => (t.node ? `${t.text}<${t.node.type.name}>` : t.text)).join('')}}`).join('')}`;
const rows = (a: ReturnType<typeof doc>, b: ReturnType<typeof doc>) => compareDocs(a, b).rows.map(show);

describe('compareDocs', () => {
  it('shows the words that were added and removed', () => {
    const before = doc(p('a', 'The big cat sat on the mat.'), p('b', 'Same.'));
    const after = doc(p('a', 'The big ', t('dog', bold), ' sat on the old mat!'), p('b', 'Same.'));
    expect(rows(before, after)).toEqual(['{The big}-{ cat}+{ dog}{ sat on the}+{ old}{ mat}-{.}+{!}', '{Same.}']);
    expect(compareDocs(before, after)).toMatchObject({ added: 2, removed: 1, moved: 0 });
  });

  it('says nothing about styles, and finds nothing in the same text', () => {
    const before = doc(p('a', 'One word.'), p('empty'));
    expect(compareDocs(before, doc(p('a', 'One ', t('wo', bold), 'rd.')))).toMatchObject({ added: 0, removed: 0, moved: 0 });
    expect(rows(before, before)).toEqual(['{One word.}']);
  });

  it('follows paragraphs that were moved, split, added and deleted', () => {
    const before = doc(p('a', 'First.'), p('b', 'Second one.'), p('c', 'Third.'), p('d', 'Fourth.'));
    expect(rows(before, doc(p('c', 'Third.'), p('a', 'First.'), p('b', 'Second two.'), p('d', 'Fourth.')))).toEqual(['~{Third.}', '{First.}', '{Second}-{ one}+{ two}{.}', '{Fourth.}']);
    expect(rows(before, doc(p('a', 'First.'), p('b', 'Second'), p('n', 'one.'), p('c', 'Third.'), p('d', 'Fourth.')))).toEqual(['{First.}', '{Second}', '+{one.}', '{Third.}', '{Fourth.}']);
    expect(rows(before, doc(p('a', 'First.'), p('b', 'Second one.'), p('d', 'Fourth.'), p('e', 'New.')))).toEqual(['{First.}', '{Second one.}', '--{Third.}', '{Fourth.}', '++{New.}']);
    // Joined.
    expect(rows(before, doc(p('a', 'First. Second one.'), p('c', 'Third.'), p('d', 'Fourth.')))).toEqual(['{First.}', '-{ Second one.}', '{Third.}', '{Fourth.}']);
  });

  it('keeps new words in their paragraph when the ones after it are deleted', () => {
    const before = doc(p('a', 'It is yours to change.'), p('b', 'The words of an outline are a list.'), p('c', 'New words begin here.'), p('d', 'End.'));
    expect(rows(before, doc(p('a', 'It is quite new words begin the end.')))).toEqual([
      '{It is}-{ yours to change}+{ quite new words begin the end}{.}',
      '--{The words of an outline are a list.}',
      '--{New words begin here.}',
      '--{End.}',
    ]);
    expect(rows(before, doc(p('a', 'It is yours to change.'), p('n', 'Something else came.'), p('m', 'The words of an outline are my list.')))).toEqual([
      '{It is yours to change.}',
      '++{Something else came.}',
      '{The words of an outline are}-{ a}+{ my}{ list.}',
      '--{New words begin here.}',
      '--{End.}',
    ]);
  });

  it('takes stray words into larger changes', () => {
    expect(rows(doc(p('a', 'Long rivers carry the cold water of spring.')), doc(p('a', 'Nobody ever asked the people who live here.')))).toEqual([
      '-{Long rivers carry the cold water of spring}+{ Nobody ever asked the people who live here}{.}',
    ]);
  });

  it('compares topics, lists, citations, notes and pictures', () => {
    const before = doc(topic('t', 'Plan'), ul('u', li('i', p('a', 'Item', cite('x'), note('Old.')))), image('g', 'River'));
    const after = doc(topic('t', 'New plan'), ul('u', li('i', p('a', 'Item', cite('x', 'y'), note('Old.')))), image('g', 'Lake'));
    expect(rows(before, after)).toEqual(['outlineTopic -{Plan}+{ New plan}', '{Item}-{<citation>}+{<citation>}{<footnote>}', 'image -{<image>}+{ <image>}']);
    expect(compareDocs(before, after)).toMatchObject({ added: 0, removed: 0 });
  });

  it('knows a text that was pasted in again', () => {
    const before = doc(p('a', 'First here.'), p('b', 'Second one is here.'), p('c', 'Third here.'));
    expect(rows(before, doc(p('x', 'First here.'), p('y', 'Second one is there.'), p('z', 'Third here.')))).toEqual(['{First here.}', '{Second one is}-{ here}+{ there}{.}', '{Third here.}']);
  });

  it('pairs equal paragraphs in order when a text was pasted in again', () => {
    const text = ['One here.', '***', 'Two here.', '***', 'Three here.', '***', 'Four here.'];
    const [before, after] = ['a', 'b'].map((id) => doc(...text.map((words, i) => p(`${id}${i}`, words))));
    expect(rows(before, after)).toEqual(text.map((words) => `{${words}}`));
    expect(compareDocs(before, after)).toMatchObject({ added: 0, removed: 0, moved: 0 });
  });

  it('counts words like the word count', () => {
    for (const text of ['he/she and/or', 'see https://example.com/a/b', '10:30', 'AT&T', 'a@b.com', 'one—two', 'one--two', "it's 3.5 well-known"]) {
      const added = compareDocs(doc(p('a', 'Start.')), doc(p('a', 'Start.'), p('b', text))).added;
      expect(added, text).toBe(docStats(doc(p('b', text))).words);
    }
    const cited = p('b', 'One ', cite('x'), 'two ', note('N.'), 'three.');
    expect(compareDocs(doc(p('a', 'Start.')), doc(p('a', 'Start.'), cited)).added).toBe(docStats(doc(cited)).words);
    // "many" begins the paragraph now, so nothing stands before it.
    expect(compareDocs(doc(p('a', 'In fact many rivers are cold.')), doc(p('a', 'many streams flow.')))).toMatchObject({ added: 3, removed: 6 });
  });

  it('finds one changed word however much was written after it', () => {
    const { pick } = random(1);
    const text = (vocabulary: string[], count: number) => Array.from({ length: count }, () => pick(vocabulary)).join(' ');
    const [river, town] = ['the of and in river water cold stone', 'the of and in street house people light'].map((list) => list.split(' '));
    // New paragraphs that share few words with the first, and ones that share most.
    for (const vocabulary of [town, river]) {
      const start = text(river, 120);
      const more = Array.from({ length: 30 }, (_, i) => p(`n${i}`, text(vocabulary, 100)));
      const [before, after] = [doc(p('a', `${start} old ${start}`)), doc(p('a', `${start} new ${start}`), ...more)];
      expect(compareDocs(before, after)).toMatchObject({ added: 3001, removed: 1 });
      expect(compareDocs(after, before)).toMatchObject({ added: 1, removed: 3001 });
    }
  });

  it('shows a long passage that was cut out of the middle or put there as just that', () => {
    const { pick } = random(2);
    const text = () => Array.from({ length: 100 }, () => pick('the of and in river water cold stone street house people light'.split(' '))).join(' ');
    const [start, end] = [text(), text()];
    const [long, short] = [doc(p('a', start), ...Array.from({ length: 25 }, (_, i) => p(`n${i}`, text())), p('z', end)), doc(p('a', `${start} ${end}`))];
    expect(compareDocs(long, short)).toMatchObject({ added: 0, removed: 2500 });
    expect(compareDocs(short, long)).toMatchObject({ added: 2500, removed: 0 });
  });

  it('holds both texts, whatever was changed', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { int, pick } = random(seed);
      const text = () => Array.from({ length: int(9) }, () => pick(['a', 'b', 'c', 'the', 'long'])).join(' ');
      const some = () => ['1', '2', '3', '4', '5', '6'].filter(() => int(3)).sort(() => int(3) - 1).map((id) => p(id, ...[text()].filter(Boolean)));
      const [before, after] = [doc(p('0', 'x'), ...some()), doc(...some(), p('7', 'y'))];
      const { rows: all } = compareDocs(before, after);
      const side = (skip: string) => all.flatMap((row) => row.parts.filter((part) => part.change !== skip).flatMap((part) => part.tokens.map((token) => token.text.trim())));
      const plain = (d: typeof before) => d.textBetween(0, d.content.size, ' ').split(' ').filter(Boolean);
      expect(side('removed'), `seed ${seed}`).toEqual(plain(after));
      // Moved paragraphs stand at their new place.
      expect(side('added').sort(), `seed ${seed}`).toEqual(plain(before).sort());
    }
  });

  it('stays quick when everything is different', () => {
    const long = (word: string) => doc(...Array.from({ length: 300 }, (_, i) => p(`${word}${i}`, Array.from({ length: 80 }, (_, j) => `${word}${i * j}`).join(' '))));
    const start = performance.now();
    expect(compareDocs(long('a'), long('b'))).toMatchObject({ added: 24000, removed: 24000 });
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
