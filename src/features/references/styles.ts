import type { CitationStyle, Reference } from '../../db/types';

/*
 * APA 7, MLA 9 and Chicago author-date (18th edition). Titles are printed as they were entered:
 * no program can tell a name from an ordinary word, so sentence case or title case is up to the writer.
 */

/** A piece of formatted text. Screen, Word, Markdown and print all render these. */
export interface Run {
  text: string;
  italic?: boolean;
}
type Part = string | Run | false;

export const STYLES: Record<CitationStyle, { name: string; heading: string }> = {
  apa: { name: 'APA 7', heading: 'References' },
  mla: { name: 'MLA 9', heading: 'Works Cited' },
  chicago: { name: 'Chicago author-date', heading: 'References' },
};

const italic = (text: string): Run => ({ text, italic: true });

/** Drops empty parts and joins neighbours that look the same. */
function runs(...parts: Part[]): Run[] {
  const out: Run[] = [];
  for (const part of parts) {
    const next = typeof part === 'string' ? { text: part } : part;
    if (!next || !next.text) continue;
    const last = out[out.length - 1];
    if (last && !last.italic === !next.italic) out[out.length - 1] = { ...last, text: last.text + next.text };
    else out.push(next);
  }
  return out;
}

export const plainRuns = (all: Run[]): string => all.map((r) => r.text).join('');

/** Ends with a full stop, unless something already ends it. Empty when there is nothing to say. */
function sentence(...parts: Part[]): Run[] {
  const content = runs(...parts);
  return !content.length || /[.?!][”’]?$/.test(plainRuns(content)) ? content : runs(...content, '.');
}

const joined = (parts: Run[][], separator: string): Run[] =>
  runs(...parts.filter((p) => p.length).flatMap((p, i) => (i ? [separator, ...p] : p)));

/* Fields */

type Author = Reference['authors'][number];

/** An organisation has a family name only. A lone given name counts as one too. */
const authorsOf = (ref: Reference): Author[] =>
  ref.authors
    .map((a) => ({ given: a.given.trim(), family: a.family.trim() }))
    .filter((a) => a.given || a.family)
    .map((a) => (a.family ? a : { given: '', family: a.given }));

/** "Martin Luther, Jr." holds a suffix behind the comma, as BibTeX and library catalogues write it. */
function splitGiven({ given }: Author): { names: string; suffix: string } {
  const [names, ...suffix] = given.split(',');
  return { names: names.trim(), suffix: suffix.join(',').trim() };
}

/** "Jean-Paul" gives "J.-P.", "J.K." gives "J. K.". */
const initials = (names: string): string =>
  names
    .replace(/\.(?=[^\s-])/g, '. ')
    .split(/\s+/)
    .map((name) => name.split('-').filter(Boolean).map((part) => `${[...part][0]}.`).join('-'))
    .filter(Boolean)
    .join(' ');

function inverted(author: Author, short = false): string {
  const { names, suffix } = splitGiven(author);
  return [author.family, short ? initials(names) : names, suffix].filter(Boolean).join(', ');
}

function natural(author: Author): string {
  const { names, suffix } = splitGiven(author);
  return [names, author.family, suffix].filter(Boolean).join(' ');
}

/** Double quotation marks inside a quoted title become single ones; `end` goes inside all of them. */
const quoted = (title: string, end = ''): string => {
  const [, words, close] = title.match(/^(.*?)(["”]?)$/s)!;
  const inner = `${words}${/[.?!]$/.test(words) ? '' : end}${close}`;
  return `“${inner.replace(/"([^"]*)"/g, '‘$1’').replaceAll('“', '‘').replaceAll('”', '’')}”`;
};

const titleOf = (ref: Reference) => ref.title.trim() || 'Untitled';
/** A book with a container is a chapter in that book. */
const isChapter = (ref: Reference) => ref.type === 'book' && !!ref.container.trim();

/** Works that stand on their own are in italics; parts of a larger work are not. */
function hasItalicTitle(style: CitationStyle, ref: Reference): boolean {
  if (ref.type === 'article' || isChapter(ref)) return false;
  if (ref.type === 'website') return style === 'apa' || (style === 'mla' && !ref.container.trim());
  return true;
}

const enDash = (pages: string) => pages.trim().replace(/\s*(?:-+|[–—])\s*/g, '–');
const withPp = (pages: string) => `${/[–,]/.test(pages) ? 'pp.' : 'p.'} ${pages}`;

/** The DOI alone, from any of the ways people write it; null when there is none in the text. */
export const normalizeDoi = (input: string): string | null => input.match(/\b10\.\d{4,9}\/\S+/)?.[0].replace(/[.,;]$/, '') ?? null;

function linkOf(ref: Reference): string {
  const doi = normalizeDoi(ref.doi);
  return doi ? `https://doi.org/${doi}` : ref.url.trim();
}

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const MLA_MONTHS = 'Jan. Feb. Mar. Apr. May June July Aug. Sept. Oct. Nov. Dec.'.split(' ');

/** Formats an ISO date; anything else is shown as written. */
function day(date: string, style: CitationStyle): string {
  const [, y, m, d] = date.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
  const month = Number(m) - 1;
  if (!MONTHS[month]) return date.trim();
  return style === 'mla' ? `${Number(d)} ${MLA_MONTHS[month]} ${y}` : `${MONTHS[month]} ${Number(d)}, ${y}`;
}

/* Order and disambiguation */

const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;
const withoutArticle = (title: string) => title.replace(/^(?:a|an|the)\s+(?=\S)/i, '').replace(/^[“"‘']/, '');

/** In bibliography order: by author, then year (title in MLA), then title. */
export function sortReferences(style: CitationStyle, refs: Reference[]): Reference[] {
  const key = (ref: Reference) => {
    const authors = authorsOf(ref);
    const title = withoutArticle(titleOf(ref));
    return {
      names: authors.length ? authors.map((a) => `${a.family}, ${a.given}`) : [title],
      // Undated works come first in APA and last in Chicago.
      year: style === 'mla' ? '' : ref.year.trim() || (style === 'apa' ? '' : 'n.d.'),
      title,
    };
  };
  return refs
    .map((ref) => ({ ref, ...key(ref) }))
    .sort((a, b) => {
      for (let i = 0; i < Math.max(a.names.length, b.names.length); i++) {
        // One author comes before the same author with others.
        if (!a.names[i] || !b.names[i]) return a.names.length - b.names.length;
        const order = compare(a.names[i], b.names[i]);
        if (order) return order;
      }
      return compare(a.year, b.year) || compare(a.title, b.title);
    })
    .map(({ ref }) => ref);
}

/** First words of a title, enough to find it in the bibliography. */
function shortTitle(style: CitationStyle, ref: Reference): string {
  const full = titleOf(ref);
  const main = full.split(/(?<=\S)[:?!]\s/)[0];
  const words = (style === 'mla' ? withoutArticle(main) : main).split(/\s+/);
  if (words.length <= 4) return words.join(' ');
  const few = words.slice(0, 4);
  while (few.length > 1 && /^(a|an|the|of|and|or|in|on|to|for|with|from|by)$/i.test(few[few.length - 1])) few.pop();
  return few.join(' ');
}

function titleLabel(style: CitationStyle, ref: Reference, end = ''): Run[] {
  const title = shortTitle(style, ref);
  return hasItalicTitle(style, ref) ? runs(italic(title), end) : runs(quoted(title, end));
}

/** Surnames as they appear in the text; empty for a work without an author. */
function nameLabel(style: CitationStyle, ref: Reference, cited: Reference[]): string {
  const [first, second, ...more] = authorsOf(ref);
  if (!first) return '';
  const short = initials(splitGiven(first).names);
  // Two people with one surname are told apart by their initials.
  const namesake = cited.some((other) => {
    const [a] = authorsOf(other);
    return a && !compare(a.family, first.family) && initials(splitGiven(a).names) !== short;
  });
  const lead = namesake && short ? `${short} ${first.family}` : first.family;
  if (!second) return lead;
  if (more.length) return `${lead} et al.`;
  return `${lead} ${style === 'apa' ? '&' : 'and'} ${second.family}`;
}

/**
 * "2020a" and "2020b" for works that would otherwise read the same in the text.
 * shortcut: "Lee, Kim, et al." and "Lee, Park, et al." of one year get letters instead of more names;
 * spell out the names when a strict APA check needs it.
 */
function yearLabels(style: CitationStyle, cited: Reference[]): Map<string, string> {
  const same = new Map<string, Reference[]>();
  for (const ref of sortReferences(style, cited)) {
    const key = `${nameLabel(style, ref, cited) || shortTitle(style, ref)}\n${ref.year.trim()}`.toLowerCase();
    same.set(key, [...(same.get(key) ?? []), ref]);
  }
  const labels = new Map<string, string>();
  for (const group of same.values()) {
    group.forEach((ref, i) => {
      const year = ref.year.trim() || 'n.d.';
      const letter = group.length > 1 ? String.fromCharCode(97 + i) : '';
      labels.set(ref.id, `${year}${letter && !/\d$/.test(year) ? '-' : ''}${letter}`);
    });
  }
  return labels;
}

/* In the text */

/** A page or range of pages, in digits or roman numerals. Anything else, such as "ch. 3", is printed as it is. */
const PAGES = /^[\divxlcdm]+(?:\s*[-–—,]\s*[\divxlcdm]+)*$/i;

/**
 * The citation as it stands in the text, with its brackets. The locator belongs to the first source.
 * `cited` holds every work the essay cites, because some forms depend on the others. A source that
 * was deleted is undefined.
 */
export function formatCitation(style: CitationStyle, refs: (Reference | undefined)[], locator: string, cited: Reference[]): Run[] {
  const known = refs.filter((r) => r !== undefined);
  const all = [...cited, ...known.filter((r) => !cited.some((c) => c.id === r.id))];
  const years = yearLabels(style, all);
  const where = locator.trim().replace(/^pp?(?:\.\s*|\s+)(?=[\divxlcdm])/i, '');
  const pages = PAGES.test(where) && enDash(where);

  const cite = (ref: Reference) => {
    const at = ref === refs[0] && where !== '';
    const name = nameLabel(style, ref, all);
    if (style === 'mla') {
      const sameAuthor = name && all.some((r) => r.id !== ref.id && nameLabel(style, r, all) === name);
      const label = !name ? titleLabel(style, ref) : sameAuthor ? runs(`${name}, `, ...titleLabel(style, ref)) : runs(name);
      return { name: '', at, year: '', text: runs(...label, at && (pages ? ` ${pages}` : `, ${where}`)) };
    }
    const year = years.get(ref.id)!;
    const comma = style === 'apa' || !/\d/.test(year) ? ',' : '';
    const label = name ? runs(name, comma) : titleLabel(style, ref, comma);
    const place = at && `, ${pages && style === 'apa' ? withPp(pages) : pages || where}`;
    return { name, at, year, text: runs(...label, ` ${year}`, place) };
  };

  const items = (style === 'mla' ? known : sortReferences(style, known)).map(cite);
  const parts: Run[][] = [];
  items.forEach((item, i) => {
    const before = items[i - 1];
    // (Lee, 2019, 2021) instead of (Lee, 2019; Lee, 2021).
    if (item.name && item.name === before?.name && !before.at && !item.at) parts.push(runs(...parts.pop()!, `, ${item.year}`));
    else parts.push(item.text);
  });
  if (known.length < refs.length) parts.push(runs('missing source'));
  return runs('(', ...joined(parts, '; '), ')');
}

/* Bibliography */

const and = (names: string[], word: string) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')}, ${word} ${names[names.length - 1]}`;

function authorLine(style: CitationStyle, authors: Author[]): string {
  if (style === 'apa') {
    const names = authors.map((a) => inverted(a, true));
    return names.length > 20 ? `${names.slice(0, 19).join(', ')}, . . . ${names[names.length - 1]}` : and(names, '&');
  }
  const names = authors.map((a, i) => (i ? natural(a) : inverted(a)));
  if (style === 'mla') return names.length > 2 ? `${names[0]}, et al.` : and(names, 'and');
  return names.length > 6 ? `${names.slice(0, 3).join(', ')}, et al.` : and(names, 'and');
}

interface Fields {
  ref: Reference;
  who: Run[];
  year: string;
  container: string;
  publisher: string;
  volume: string;
  issue: string;
  pages: string;
  link: string;
}

function apa({ ref, who, year, container, publisher, volume, issue, pages, link }: Fields): Run[][] {
  const title = hasItalicTitle('apa', ref) ? sentence(italic(titleOf(ref))) : sentence(titleOf(ref));
  const date = runs(`(${year}).`);
  const isAuthor = (name: string) => plainRuns(who) === plainRuns(sentence(name));
  const source = {
    article: [
      sentence(
        italic([container, volume].filter(Boolean).join(', ')),
        issue && `${volume || !container ? '' : ', '}(${issue})`,
        pages && `${container || volume || issue ? ', ' : ''}${pages}`,
      ),
    ],
    book: container
      ? [sentence('In ', italic(container), pages && ` (${withPp(pages)})`), sentence(publisher)]
      : [isAuthor(publisher) ? [] : sentence(publisher)],
    website: [isAuthor(container) ? [] : sentence(container)],
  }[ref.type];
  const retrieved = ref.type === 'website' && !ref.year.trim() && ref.accessed.trim() && link;
  // No full stop behind an address, so it can be copied.
  const end = runs(retrieved ? `Retrieved ${day(ref.accessed, 'apa')}, from ${link}` : link);
  return who.length ? [who, date, title, ...source, end] : [title, date, ...source, end];
}

function mla({ ref, who, container, publisher, volume, issue, pages, link }: Fields): Run[][] {
  const title = hasItalicTitle('mla', ref) ? sentence(italic(titleOf(ref))) : runs(quoted(titleOf(ref), '.'));
  const details = joined(
    [
      runs(italic(container)),
      runs(publisher !== container && ref.type !== 'article' && publisher),
      runs(ref.type === 'article' && volume && `vol. ${volume}`),
      runs(ref.type === 'article' && issue && `no. ${issue}`),
      runs(ref.year.trim()),
      runs(ref.type !== 'website' && container && pages && withPp(pages)),
      runs(link),
    ],
    ', ',
  );
  const accessed = ref.type === 'website' && ref.accessed.trim();
  return [who, title, sentence(...details), sentence(accessed && `Accessed ${day(accessed, 'mla')}`)];
}

function chicago({ ref, who, year, container, publisher, volume, issue, pages, link }: Fields): Run[][] {
  const title = hasItalicTitle('chicago', ref) ? sentence(italic(titleOf(ref))) : runs(quoted(titleOf(ref), '.'));
  const number = issue && (volume ? ` (${issue})` : `${container ? ', ' : ''}no. ${issue}`);
  const colon = !volume && !issue ? (container ? ', ' : '') : issue ? ': ' : ':';
  const source = {
    article: [sentence(italic(container), volume && `${container ? ' ' : ''}${volume}`, number, pages && `${colon}${pages}`)],
    book: container ? [sentence('In ', italic(container), pages && `, ${pages}`), sentence(publisher)] : [sentence(publisher)],
    website: [
      plainRuns(who) === plainRuns(sentence(container)) ? [] : sentence(container),
      sentence(!ref.year.trim() && ref.accessed.trim() && `Accessed ${day(ref.accessed, 'chicago')}`),
    ],
  }[ref.type];
  const date = sentence(year);
  return who.length ? [who, date, title, ...source, sentence(link)] : [title, date, ...source, sentence(link)];
}

/** The entries for the works an essay cites, in order. */
export function bibliography(style: CitationStyle, cited: Reference[]): { ref: Reference; runs: Run[] }[] {
  const years = yearLabels(style, cited);
  let previous = '';
  return sortReferences(style, cited).map((ref) => {
    const authors = authorsOf(ref);
    const same = JSON.stringify(authors);
    // MLA replaces the names of the entry above with hyphens.
    const repeated = style === 'mla' && authors.length > 0 && same === previous;
    previous = same;
    const fields: Fields = {
      ref,
      who: repeated ? runs('---.') : sentence(authorLine(style, authors)),
      year: years.get(ref.id)!,
      container: ref.container.trim(),
      publisher: ref.publisher.trim(),
      volume: ref.volume.trim(),
      issue: ref.issue.trim(),
      pages: enDash(ref.pages),
      link: linkOf(ref),
    };
    return { ref, runs: joined({ apa, mla, chicago }[style](fields), ' ') };
  });
}
