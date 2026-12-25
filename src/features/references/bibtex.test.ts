import { describe, expect, it } from 'vitest';
import { parseBibtex, sameWork, writeBibtex } from './bibtex';

const one = (text: string) => {
  const { references, problems } = parseBibtex(text);
  expect(problems).toEqual([]);
  expect(references).toHaveLength(1);
  return references[0];
};
const authors = (names: string) => one(`@book{k, title={T}, author={${names}}}`).authors;

describe('parseBibtex', () => {
  it('reads braces, quotes, numbers, macros and joins', () => {
    const found = one(`
      % a comment line
      @string{jom = "Journal of Maps"}
      @comment{ignored @article{x, title={No}} }
      @Article{lee2020,
        author  = "Lee, Ann and Kim, Bo",
        title   = {The {DNA} of \\emph{Rivers} \\& Roads},
        journal = jom # { Online},
        year = 2020, volume = {12}, number = 3,
        pages = {45--67},
        doi = {https://doi.org/10.1000/ab_c},
        keywords = {maps, rivers; maps},
      }`);
    expect(found).toEqual({
      type: 'article',
      title: 'The DNA of Rivers & Roads',
      authors: [{ family: 'Lee', given: 'Ann' }, { family: 'Kim', given: 'Bo' }],
      year: '2020',
      container: 'Journal of Maps Online',
      publisher: '',
      volume: '12',
      issue: '3',
      pages: '45–67',
      doi: '10.1000/ab_c',
      url: '',
      accessed: '',
      tags: ['maps', 'rivers'],
    });
  });

  it('reads every form of a name', () => {
    expect(authors('Ann Marie Lee')).toEqual([{ family: 'Lee', given: 'Ann Marie' }]);
    expect(authors('Ludwig van Beethoven and van Gogh, Vincent')).toEqual([
      { family: 'van Beethoven', given: 'Ludwig' },
      { family: 'van Gogh', given: 'Vincent' },
    ]);
    expect(authors('King, Jr., Martin Luther')).toEqual([{ family: 'King', given: 'Martin Luther, Jr.' }]);
    expect(authors('{Barnes and Noble, Inc.} and Plato and others')).toEqual([
      { family: 'Barnes and Noble, Inc.', given: '' },
      { family: 'Plato', given: '' },
    ]);
  });

  it('turns LaTeX accents and letters into text', () => {
    expect(authors(`G{\\"o}del, Kurt and Erd\\H{o}s, Paul and {\\O}rsted, Hans and Mu\\~noz, Jos\\'e and Fran\\c{c}ois, \\'{E}mile`).map((a) => `${a.given} ${a.family}`)).toEqual([
      'Kurt Gödel', 'Paul Erdős', 'Hans Ørsted', 'José Muñoz', 'Émile François',
    ]);
    expect(one("@book{k, title={na{\\\"\\i}ve ``quotes'' --- 5\\% of Stra{\\ss}e}}").title).toBe('naïve “quotes” — 5% of Straße');
    expect(one('@book{k, title={The $\\alpha$ of \\textasciitilde{}x, a -{}- b}}').title).toBe('The α of ~x, a -- b');
  });

  it('keeps amounts of money, also when it reads its own file back', () => {
    const [money] = parseBibtex(String.raw`@book{a, title={Living on \$5 to \$10 a day}}`).references;
    expect(money.title).toBe('Living on $5 to $10 a day');
    expect(parseBibtex(writeBibtex([{ ...money, id: 'a' }]).text).references[0].title).toBe(money.title);
  });

  it('chooses the type and where the container comes from', () => {
    const chapter = one('@incollection{k, title={C}, booktitle={B}, publisher={P}, pages={1-9}, date={2020-05-01}}');
    expect(chapter).toMatchObject({ type: 'book', container: 'B', publisher: 'P', pages: '1–9', year: '2020' });
    const site = one('@misc{k, title={S}, howpublished={\\url{https://example.org/~ann/a_b}}, urldate={2024-01-02}, organization={Org}}');
    expect(site).toMatchObject({ type: 'website', container: 'Org', url: 'https://example.org/~ann/a_b', accessed: '2024-01-02' });
    expect(one('@phdthesis{k, title={D}, school={MIT}}')).toMatchObject({ type: 'book', publisher: 'MIT' });
  });

  it('never keeps an unsafe address', () => {
    expect(one('@online{k, title={T}, url={javascript:alert(1)}}').url).toBe('');
  });

  it('reports what it cannot read and imports the rest', () => {
    const { references, problems } = parseBibtex('@book{open, title={A\n@book{ok, title={B}}\n@book{none, year=2000}\n@book{bad, title={C} oops}');
    expect(references.map((r) => r.title)).toEqual(['B']);
    expect(problems).toEqual(['“open”: the closing brace is missing.', '“none”: there is no title.', '“bad”: the text near “oops” cannot be read.']);
    expect(parseBibtex('just text')).toEqual({ references: [], keys: [], problems: [] });
  });
});

it('recognises a work that is already there', () => {
  const a = one('@article{k, title={Same}, author={Lee, Ann}, year=2020, doi={10.1000/X}}');
  expect(sameWork(a, { ...a, title: 'Other', doi: 'https://doi.org/10.1000/x' })).toBe(true);
  expect(sameWork({ ...a, doi: '' }, { ...a, title: 'SAME' })).toBe(true);
  expect(sameWork(a, { ...a, doi: '10.1000/y' })).toBe(false);
});
