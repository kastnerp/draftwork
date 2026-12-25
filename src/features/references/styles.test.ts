import { describe, expect, it } from 'vitest';
import type { CitationStyle, Reference } from '../../db/types';
import { bibliography, formatCitation, normalizeDoi, type Run } from './styles';

let count = 0;
const ref = (fields: Partial<Reference>): Reference => ({
  id: `r${count++}`,
  type: 'book',
  title: '',
  authors: [],
  year: '',
  container: '',
  publisher: '',
  volume: '',
  issue: '',
  pages: '',
  doi: '',
  url: '',
  accessed: '',
  tags: [],
  ...fields,
});
/** "Ann Lee; Bo Kim; {World Bank}" */
const people = (names: string) =>
  names.split('; ').map((n) => {
    if (n.startsWith('{')) return { given: '', family: n.slice(1, -1) };
    const at = n.lastIndexOf(' ');
    return { given: n.slice(0, at), family: n.slice(at + 1) };
  });
const show = (runs: Run[]) => runs.map((r) => (r.italic ? `*${r.text}*` : r.text)).join('');
const entry = (style: CitationStyle, r: Reference) => show(bibliography(style, [r])[0].runs);
const cite = (style: CitationStyle, refs: Reference[], locator = '', cited = refs) => show(formatCitation(style, refs, locator, cited));
const STYLES = ['apa', 'mla', 'chicago'] as const;
const all = <T>(get: (style: CitationStyle) => T) => STYLES.map(get);

const article = ref({
  type: 'article',
  title: 'Rivers and Roads',
  authors: people('Ann Marie Lee; Bo Kim'),
  year: '2020',
  container: 'Journal of Maps',
  volume: '12',
  issue: '3',
  pages: '45--67',
  doi: 'https://doi.org/10.1000/xyz123',
});
const book = ref({ title: 'The Long Walk', authors: people('Ann Lee'), year: '2019', publisher: 'North Press' });

describe('bibliography', () => {
  it('formats an article', () => {
    expect(all((s) => entry(s, article))).toEqual([
      'Lee, A. M., & Kim, B. (2020). Rivers and Roads. *Journal of Maps, 12*(3), 45–67. https://doi.org/10.1000/xyz123',
      'Lee, Ann Marie, and Bo Kim. “Rivers and Roads.” *Journal of Maps*, vol. 12, no. 3, 2020, pp. 45–67, https://doi.org/10.1000/xyz123.',
      'Lee, Ann Marie, and Bo Kim. 2020. “Rivers and Roads.” *Journal of Maps* 12 (3): 45–67. https://doi.org/10.1000/xyz123.',
    ]);
  });

  it('formats a book and a chapter', () => {
    expect(all((s) => entry(s, book))).toEqual([
      'Lee, A. (2019). *The Long Walk*. North Press.',
      'Lee, Ann. *The Long Walk*. North Press, 2019.',
      'Lee, Ann. 2019. *The Long Walk*. North Press.',
    ]);
    const chapter = { ...book, title: 'Setting Out', container: 'Walks', pages: '10-20' };
    expect(all((s) => entry(s, chapter))).toEqual([
      'Lee, A. (2019). Setting Out. In *Walks* (pp. 10–20). North Press.',
      'Lee, Ann. “Setting Out.” *Walks*, North Press, 2019, pp. 10–20.',
      'Lee, Ann. 2019. “Setting Out.” In *Walks*, 10–20. North Press.',
    ]);
  });

  it('formats a website, with the access date where the style wants it', () => {
    const site = ref({
      type: 'website',
      title: 'How Bridges Stand',
      authors: people('{Bridge Trust}'),
      container: 'Bridge Trust',
      url: 'https://example.org/bridges',
      accessed: '2024-09-03',
    });
    expect(all((s) => entry(s, site))).toEqual([
      'Bridge Trust. (n.d.). *How Bridges Stand*. Retrieved September 3, 2024, from https://example.org/bridges',
      'Bridge Trust. “How Bridges Stand.” *Bridge Trust*, https://example.org/bridges. Accessed 3 Sept. 2024.',
      'Bridge Trust. n.d. “How Bridges Stand.” Accessed September 3, 2024. https://example.org/bridges.',
    ]);
    const dated = { ...site, year: '2021', container: 'Structures Weekly' };
    expect(all((s) => entry(s, dated))).toEqual([
      'Bridge Trust. (2021). *How Bridges Stand*. Structures Weekly. https://example.org/bridges',
      'Bridge Trust. “How Bridges Stand.” *Structures Weekly*, 2021, https://example.org/bridges. Accessed 3 Sept. 2024.',
      'Bridge Trust. 2021. “How Bridges Stand.” Structures Weekly. https://example.org/bridges.',
    ]);
  });

  it('puts the title first when there is no author', () => {
    expect(all((s) => entry(s, { ...book, authors: [{ given: ' ', family: '' }] }))).toEqual([
      '*The Long Walk*. (2019). North Press.',
      '*The Long Walk*. North Press, 2019.',
      '*The Long Walk*. 2019. North Press.',
    ]);
  });

  it('leaves no stray punctuation when fields are missing', () => {
    expect(all((s) => entry(s, ref({ title: 'Alone' })))).toEqual(['*Alone*. (n.d.).', '*Alone*.', '*Alone*. n.d.']);
    expect(all((s) => entry(s, ref({ type: 'website' })))).toEqual(['*Untitled*. (n.d.).', '*Untitled*.', '“Untitled.” n.d.']);
    const parts: Partial<Reference>[] = [{ volume: '4' }, { issue: '2' }, { pages: '9' }, { volume: '4', pages: '9-12' }, { issue: '2', pages: '9' }];
    const shown = parts.map((p) => all((s) => entry(s, ref({ type: 'article', title: 'Why?', authors: people('A Lee'), year: '1999', container: 'Notes', ...p }))));
    expect(shown.map(([a]) => a.replace('Lee, A. (1999). Why? ', ''))).toEqual([
      '*Notes, 4*.', '*Notes*, (2).', '*Notes*, 9.', '*Notes, 4*, 9–12.', '*Notes*, (2), 9.',
    ]);
    expect(shown.map(([, m]) => m.replace('Lee, A. “Why?” ', ''))).toEqual([
      '*Notes*, vol. 4, 1999.', '*Notes*, no. 2, 1999.', '*Notes*, 1999, p. 9.', '*Notes*, vol. 4, 1999, pp. 9–12.', '*Notes*, no. 2, 1999, p. 9.',
    ]);
    expect(shown.map(([, , c]) => c.replace('Lee, A. 1999. “Why?” ', ''))).toEqual([
      '*Notes* 4.', '*Notes*, no. 2.', '*Notes*, 9.', '*Notes* 4:9–12.', '*Notes*, no. 2: 9.',
    ]);
  });

  it('turns quotation marks inside a quoted title into single ones', () => {
    expect(entry('mla', { ...article, title: 'On "Ends" and “Means”' })).toContain('“On ‘Ends’ and ‘Means.’”');
  });

  it('lists many authors as each style asks', () => {
    const names = (n: number) => people(Array.from({ length: n }, (_, i) => `Ann ${String.fromCharCode(65 + i)}x`).join('; '));
    const line = (s: CitationStyle, n: number) => entry(s, { ...book, authors: names(n) }).split(/ \(2019|\. (?=\*|2019)/)[0];
    expect(line('apa', 3)).toBe('Ax, A., Bx, A., & Cx, A.');
    expect(line('mla', 2)).toBe('Ax, Ann, and Ann Bx');
    expect(line('mla', 3)).toBe('Ax, Ann, et al');
    expect(line('chicago', 6)).toBe('Ax, Ann, Ann Bx, Ann Cx, Ann Dx, Ann Ex, and Ann Fx');
    expect(line('chicago', 7)).toBe('Ax, Ann, Ann Bx, Ann Cx, et al');
    expect(line('apa', 20)).toMatch(/Sx, A\., & Tx, A\.$/);
    expect(line('apa', 21)).toMatch(/Sx, A\., \. \. \. Ux, A\.$/);
  });

  it('handles hyphens, run-together initials, suffixes and particles', () => {
    const authors = [
      { given: 'Jean-Paul', family: 'Sartre' },
      { given: 'J.R.R.', family: 'Tolkien' },
      { given: 'Martin Luther, Jr.', family: 'King' },
      { given: 'Vincent', family: 'van Gogh' },
      { given: 'Émile', family: 'Zola' },
    ];
    expect(entry('apa', { ...book, authors })).toMatch(
      /^Sartre, J\.-P\., Tolkien, J\. R\. R\., King, M\. L\., Jr\., van Gogh, V\., & Zola, É\. \(2019\)/,
    );
    expect(entry('chicago', { ...book, authors })).toMatch(/^Sartre, Jean-Paul, J\.R\.R\. Tolkien, Martin Luther King Jr\., Vincent van Gogh, and Émile Zola\. 2019/);
  });

  it('sorts by author, year and title, ignoring articles and case', () => {
    const list = [
      ref({ title: 'The Apple', year: '2001' }),
      ref({ title: 'b', authors: people('Ann Lee; Bo Kim'), year: '1990' }),
      ref({ title: 'c', authors: people('Ann Lee'), year: '2005' }),
      ref({ title: 'd', authors: people('Ann Lee') }),
      ref({ title: 'a', authors: people('Ann Lee'), year: '2010' }),
      ref({ title: 'e', authors: people('Al ångström') }),
    ];
    const order = (s: CitationStyle) => bibliography(s, list).map((e) => e.ref.title).join(' ');
    expect(order('apa')).toBe('e The Apple d c a b');
    expect(order('chicago')).toBe('e The Apple c a d b');
    expect(order('mla')).toBe('e The Apple a c d b');
  });

  it('replaces a repeated author with hyphens in MLA only', () => {
    const second = { ...book, id: 'second', title: 'Under Way' };
    expect(bibliography('mla', [book, second]).map((e) => show(e.runs))).toEqual(['Lee, Ann. *The Long Walk*. North Press, 2019.', '---. *Under Way*. North Press, 2019.']);
    expect(show(bibliography('apa', [book, second])[1].runs)).toMatch(/^Lee, A\. \(2019b\)/);
  });
});

describe('in the text', () => {
  it('names one, two and more authors', () => {
    const by = (names: string) => ({ ...book, authors: people(names) });
    expect(all((s) => cite(s, [by('Ann Lee')], '12'))).toEqual(['(Lee, 2019, p. 12)', '(Lee 12)', '(Lee 2019, 12)']);
    expect(all((s) => cite(s, [by('Ann Lee; Bo Kim')]))).toEqual(['(Lee & Kim, 2019)', '(Lee and Kim)', '(Lee and Kim 2019)']);
    expect(all((s) => cite(s, [by('Ann Lee; Bo Kim; Cy Roe')], '12-15'))).toEqual([
      '(Lee et al., 2019, pp. 12–15)',
      '(Lee et al. 12–15)',
      '(Lee et al. 2019, 12–15)',
    ]);
    expect(cite('apa', [by('{World Health Organization}')])).toBe('(World Health Organization, 2019)');
  });

  it('reads page numbers however they are typed and keeps other places as they are', () => {
    expect(['p. 12', 'pp. 12, 14', 'p 3', 'xi-xii'].map((l) => cite('apa', [book], l))).toEqual([
      '(Lee, 2019, p. 12)', '(Lee, 2019, pp. 12, 14)', '(Lee, 2019, p. 3)', '(Lee, 2019, pp. xi–xii)',
    ]);
    expect(all((s) => cite(s, [book], 'ch. 3'))).toEqual(['(Lee, 2019, ch. 3)', '(Lee, ch. 3)', '(Lee 2019, ch. 3)']);
  });

  it('uses a short title without an author', () => {
    const title = 'The History of the River and Its People: A Survey';
    const [b, a] = [ref({ title, year: '2001' }), ref({ type: 'article', title, year: '2001' })];
    expect(all((s) => cite(s, [b], '4'))).toEqual([
      '(*The History*, 2001, p. 4)',
      '(*History of the River* 4)',
      '(*The History* 2001, 4)',
    ]);
    expect(all((s) => cite(s, [a]))).toEqual(['(“The History,” 2001)', '(“History of the River”)', '(“The History” 2001)']);
  });

  it('marks undated work', () => {
    expect(all((s) => cite(s, [{ ...book, year: '' }]))).toEqual(['(Lee, n.d.)', '(Lee)', '(Lee, n.d.)']);
  });

  it('tells apart works of one author and year', () => {
    const second = { ...book, id: 'second', title: 'Another Road' };
    expect(all((s) => cite(s, [book], '', [book, second]))).toEqual(['(Lee, 2019b)', '(Lee, *Long Walk*)', '(Lee 2019b)']);
    expect(cite('apa', [{ ...book, year: '' }], '', [{ ...book, year: '' }, { ...second, year: '' }])).toBe('(Lee, n.d.-b)');
  });

  it('tells apart authors with one surname', () => {
    const other = { ...book, id: 'other', authors: people('Bruce Lee'), year: '2000' };
    expect(all((s) => cite(s, [book], '', [book, other]))).toEqual(['(A. Lee, 2019)', '(A. Lee)', '(A. Lee 2019)']);
    // The same person, once written with an initial only.
    expect(cite('apa', [book], '', [book, { ...other, authors: people('A. Lee') }])).toBe('(Lee, 2019)');
  });

  it('joins several sources, with the page beside the first one given', () => {
    const later = { ...book, id: 'later', year: '2021' };
    const kim = { ...book, id: 'kim', authors: people('Bo Kim') };
    expect(cite('apa', [book, later, kim])).toBe('(Kim, 2019; Lee, 2019, 2021)');
    expect(cite('apa', [book, later, kim], '7')).toBe('(Kim, 2019; Lee, 2019, p. 7; Lee, 2021)');
    expect(cite('mla', [book, kim], '7')).toBe('(Lee 7; Kim)');
    expect(cite('chicago', [book, later])).toBe('(Lee 2019, 2021)');
  });

  it('shows a deleted source instead of hiding it', () => {
    expect(show(formatCitation('apa', [undefined], '3', []))).toBe('(missing source)');
    expect(show(formatCitation('apa', [book, undefined], '', [book]))).toBe('(Lee, 2019; missing source)');
  });
});

it('finds the DOI in what people paste', () => {
  expect(['10.1000/x', 'doi:10.1000/x', 'http://dx.doi.org/10.1000/x.', ' https://doi.org/10.1000/x '].map(normalizeDoi)).toEqual(Array(4).fill('10.1000/x'));
  expect(normalizeDoi('none')).toBeNull();
});
