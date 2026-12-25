import { normalizeLink } from '../../core/links';
import type { Reference } from '../../db/types';
import { normalizeDoi } from './styles';

export type NewReference = Omit<Reference, 'id'>;

/** The last text with a brace that nothing closes. From the second one on it has them all, as each costs a look at the whole text. */
let unclosed = { text: '', at: new Set<number>() };

/** Index just behind the brace that closes the one at `open`, or -1. */
export function closing(text: string, open: number): number {
  if (unclosed.at.has(open) && unclosed.text === text) {
    // Two equal strings are compared sign by sign, the same one is not.
    unclosed.text = text;
    return -1;
  }
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i + 1;
  }
  const at: number[] = [];
  const again = unclosed.text === text;
  for (let i = open; again && i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') at.push(i);
    else if (text[i] === '}') at.pop();
  }
  unclosed = { text, at: new Set(at) };
  return -1;
}

/** Combining characters, by the LaTeX command that puts them on a letter. */
export const ACCENTS: Record<string, string> = {
  '`': '\u0300', "'": '\u0301', '^': '\u0302', '~': '\u0303', '=': '\u0304', u: '\u0306', '.': '\u0307', '"': '\u0308',
  r: '\u030a', H: '\u030b', v: '\u030c', d: '\u0323', c: '\u0327', k: '\u0328',
};
export const LETTERS: Record<string, string> = {
  ss: 'ß', o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', i: 'i', j: 'j', dh: 'ð', DH: 'Ð', th: 'þ', TH: 'Þ',
  textendash: '–', textemdash: '—', textquoteright: '’', textquoteleft: '‘', ldots: '…', dots: '…',
  textbackslash: '\\', textasciitilde: '~', textasciicircum: '^', textminus: '\u2212', thinspace: '\u2009',
};

export const MATH: Record<string, string> = {
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', leftrightarrow: '↔', times: '×', cdot: '·', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', sim: '~', infty: '∞', circ: '°', degree: '°', ldots: '…', dots: '…', cdots: '…', square: '☐', Box: '☐', boxtimes: '☒', checkmark: '✓', bullet: '•', star: '★', percent: '%',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
  tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};

const LEVEL = '0123456789+-';
/** Raised and lowered digits, which few fonts have, by the command that sets them. */
export const RAISED: Record<string, string> = { textsuperscript: '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻', textsubscript: '₀₁₂₃₄₅₆₇₈₉₊₋' };
export const raise = (command: string, text: string) => text.replace(/[\d+-]/g, (char) => RAISED[command][LEVEL.indexOf(char)]);

/** Signs that would mean something to the steps still to come, put aside until the last one. */
const ASIDE = '{}\\~';
const aside = (text: string) => text.replace(/[{}\\~]/, (char) => String.fromCharCode(1 + ASIDE.indexOf(char)));

/** LaTeX text as a person would read it. Unknown commands lose their name and keep their text. */
function clean(tex: string): string {
  return tex
    .replaceAll('\\mbox{-}', '\u2011')
    .replace(/\\(textsuperscript|textsubscript)\{([\d+,-]+)\}/g, (_, command, text) => raise(command, text))
    .replace(/\\([`'^~="]|[uvHcdkr.](?![a-zA-Z]))\s*(?:\{\s*(\\[ij]|[^{}\\])\s*\}|(\\[ij]|[a-zA-Z]))/g, (_, accent, braced, bare) =>
      `${(braced ?? bare).replace('\\', '')}${ACCENTS[accent]}`.normalize('NFC'),
    )
    // An escaped dollar sign is money, not the start of a formula.
    .replace(/(\\[\s\S])|\$((?:[^$\\]|\\[\s\S])*)\$/g, (all, escaped, inside) => escaped ?? (inside.includes('\\') ? `${inside}{}` : all))
    .replace(/\\([a-zA-Z]+)(?:\{\}|\s+|(?![a-zA-Z]))/g, (_, name) => aside(LETTERS[name] ?? MATH[name] ?? ''))
    .replace(/\\([^a-zA-Z])/g, (_, char) => (/[&%$#_{}]/.test(char) ? aside(char) : /[\\\s,;:]/.test(char) ? ' ' : ''))
    .replaceAll('---', '—')
    .replaceAll('--', '–')
    .replaceAll('``', '“')
    .replaceAll("''", '”')
    .replaceAll('~', ' ')
    .replace(/[{}]/g, '')
    .replace(/[\u0001-\u0004]/g, (char) => ASIDE[char.charCodeAt(0) - 1])
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits at a separator that is not inside braces. */
function splitOutside(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') {
      const end = closing(text, i);
      if (end < 0) break;
      i = end - 1;
      continue;
    }
    separator.lastIndex = i;
    const hit = separator.exec(text);
    if (hit) {
      parts.push(text.slice(start, i));
      start = i + hit[0].length;
      i = start - 1;
    }
  }
  return [...parts, text.slice(start)];
}

/** "Family, Given", "Family, Jr., Given", "Given von Family" or "{An Organisation}". */
function parseName(name: string): Reference['authors'][number] {
  const parts = splitOutside(name, /,/y).map((p) => p.trim());
  if (parts.length > 2) return { family: clean(parts[0]), given: [parts.slice(2).join(' '), parts[1]].map(clean).filter(Boolean).join(', ') };
  if (parts.length === 2) return { family: clean(parts[0]), given: clean(parts[1]) };
  const words = splitOutside(name.trim(), /\s+/y);
  const particle = words.findIndex((w, i) => i < words.length - 1 && /^\p{Ll}/u.test(clean(w)));
  const at = particle < 0 ? words.length - 1 : particle;
  return { family: clean(words.slice(at).join(' ')), given: clean(words.slice(0, at).join(' ')) };
}

type Fields = Record<string, string>;

const TYPES: Record<string, Reference['type']> = {
  article: 'article',
  periodical: 'article',
  online: 'website',
  electronic: 'website',
  www: 'website',
};

function toReference(kind: string, raw: Fields): NewReference {
  const get = (...names: string[]) => names.map((n) => clean(raw[n] ?? '')).find(Boolean) ?? '';
  // An address may hold "~" and "%", which mean something else in LaTeX text.
  const address = (raw.url || raw.howpublished?.match(/\\url\s*\{([^}]*)\}|https?:\/\/[^\s}]+/)?.slice().reverse().find(Boolean) || '')
    .replace(/^\{|\}$/g, '')
    .replace(/\\([%_&#~])/g, '$1')
    .trim();
  const url = normalizeLink(address) ?? '';
  const journal = get('journal', 'journaltitle');
  const type = TYPES[kind] ?? (kind === 'misc' || kind === 'unpublished' ? (journal ? 'article' : url ? 'website' : 'book') : 'book');
  const title = [get('title'), get('subtitle')].filter(Boolean).join(': ');
  const publisher = get('publisher', 'institution', 'school', 'organization');
  return {
    type,
    title,
    authors: splitOutside(raw.author || raw.editor || '', /\s+and\s+/iy)
      .filter((n) => n.trim() && n.trim().toLowerCase() !== 'others')
      .map(parseName),
    year: get('year') || get('date').slice(0, 4),
    container: type === 'article' ? journal : type === 'website' ? get('journal', 'organization', 'publisher') : get('booktitle'),
    publisher: type === 'website' ? '' : publisher,
    volume: get('volume'),
    issue: get('number', 'issue'),
    pages: get('pages').replace(/\s*[-–]+\s*/g, '–'),
    doi: normalizeDoi(raw.doi?.replace(/[{}\\]/g, '') ?? '') ?? '',
    url,
    accessed: get('urldate') || (get('note').match(/^Accessed (.+)/)?.[1] ?? ''),
    tags: [...new Set(get('keywords').split(/[,;]/).map((t) => t.trim()).filter(Boolean))],
  };
}

const MONTHS = Object.fromEntries('jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').map((m) => [m, m]));

/** Reads `name = value, ...` where a value is braced, quoted, a number or a macro, joined with "#". */
function parseFields(body: string, macros: Fields): Fields {
  const fields: Fields = {};
  const start = /\s*,?\s*([^\s=,{}"]+)\s*=\s*/y;
  let i = 0;
  for (let hit; (start.lastIndex = i), (hit = start.exec(body)); ) {
    i = start.lastIndex;
    let value = '';
    for (;;) {
      let end: number;
      if (body[i] === '{') {
        end = closing(body, i);
        if (end < 0) throw new Error('a brace is not closed');
        value += body.slice(i + 1, end - 1);
      } else if (body[i] === '"') {
        end = i + 1;
        while (end < body.length && body[end] !== '"') end = body[end] === '{' ? Math.max(closing(body, end), end + 1) : end + 1;
        if (end >= body.length) throw new Error('a quotation mark is not closed');
        value += body.slice(i + 1, end++);
      } else {
        const word = body.slice(i).match(/^[^\s,#{}"]*/)![0];
        end = i + word.length;
        value += macros[word.toLowerCase()] ?? word;
      }
      const more = body.slice(end).match(/^\s*#\s*/);
      i = end + (more?.[0].length ?? 0);
      if (!more) break;
    }
    fields[hit[1].toLowerCase()] = value;
  }
  if (body.slice(i).replace(/[\s,]/g, '')) throw new Error(`the text near “${body.slice(i).trim().slice(0, 30)}” cannot be read`);
  return fields;
}

/** Reads BibTeX. Entries that cannot be read are listed in `problems`; the others still come through. `keys` goes with `references`. */
export function parseBibtex(text: string): { references: NewReference[]; keys: string[]; problems: string[] } {
  const references: NewReference[] = [];
  const keys: string[] = [];
  const problems: string[] = [];
  const macros: Fields = { ...MONTHS };
  const head = /@\s*([a-z]+)\s*\{/gi;
  for (let hit; (hit = head.exec(text)); ) {
    const kind = hit[1].toLowerCase();
    const open = head.lastIndex - 1;
    const end = closing(text, open);
    const key = kind === 'string' ? '' : (text.slice(open + 1).match(/^\s*([^\s,={}"]*)\s*,/)?.[1] ?? '');
    const name = key ? `“${key}”` : `Entry ${references.length + problems.length + 1}`;
    if (end < 0) {
      // Go on behind this entry's head, so one missing brace does not hide the rest.
      problems.push(`${name}: the closing brace is missing.`);
      continue;
    }
    head.lastIndex = end;
    if (kind === 'comment' || kind === 'preamble') continue;
    const body = text.slice(open + 1, end - 1);
    try {
      if (kind === 'string') {
        Object.assign(macros, parseFields(body, macros));
        continue;
      }
      const reference = toReference(kind, parseFields(body.replace(/^[^,=]*(?:,|$)/, ''), macros));
      if (reference.title) {
        references.push(reference);
        keys.push(key);
      } else problems.push(`${name}: there is no title.`);
    } catch (error) {
      problems.push(`${name}: ${(error as Error).message}.`);
    }
  }
  return { references, keys, problems };
}

/** True when both describe the same work: one DOI, or the same title, year and first author. */
export function sameWork(a: NewReference, b: NewReference): boolean {
  const [x, y] = [normalizeDoi(a.doi), normalizeDoi(b.doi)];
  if (x && y) return x.toLowerCase() === y.toLowerCase();
  const key = (r: NewReference) => [r.title, r.year, r.authors[0]?.family ?? ''].join('\n').toLowerCase().replace(/[^\S\n]+/g, ' ').trim();
  return key(a) === key(b);
}

const ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
  '\u00a0': '~', '\u00ad': '\\-', '\u2009': '\\thinspace{}', '\u202f': '\\,', '\u2011': '\\mbox{-}',
};

/** Plain text for a LaTeX or BibTeX file. Pairs such as "--" would turn into another character, so they are parted. */
export const escapeTex = (text: string): string =>
  text
    // The fonts of LuaLaTeX print a box for most of these spaces.
    .replace(/[\t-\r\u2000-\u2008\u200a\u2028\u2029\u205f\u3000]/g, ' ')
    // LaTeX stops at control characters, which come along with pasted text.
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[\\{}$&#_%~^\u00a0\u00ad\u2009\u202f\u2011]/g, (char) => ESCAPES[char] ?? `\\${char}`)
    .replace(/([-'`,<>])(?=\1)/g, '$1{}')
    .replace(/([?!])(?=`)/g, '$1{}')
    .replace(/[⁰¹²³⁴-⁹⁺⁻]+|[₀-₉₊₋]+/g, (run) => {
      const command = RAISED.textsubscript.includes(run[0]) ? 'textsubscript' : 'textsuperscript';
      return `\\${command}{${run.replace(/./g, (char) => LEVEL[RAISED[command].indexOf(char)])}}`;
    });

const ENTRY_TYPES: Record<Reference['type'], string> = { article: 'article', book: 'book', website: 'online' };

/** BibTeX entries for BibLaTeX, with the key of each reference by its id. */
export function writeBibtex(references: Reference[]): { text: string; keys: Map<string, string> } {
  const keys = new Map<string, string>();
  const entries = references.map((ref) => {
    const word = ref.authors[0]?.family || ref.authors[0]?.given || ref.title;
    const stem = word.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 24) + ref.year.replace(/\D/g, '').slice(0, 4) || 'source';
    let key = stem;
    for (let n = 2; [...keys.values()].includes(key); n++) key = `${stem}-${n}`;
    keys.set(ref.id, key);

    const chapter = ref.type === 'book' && ref.container.trim();
    const name = ({ given, family }: Reference['authors'][number]) => {
      const [names, ...suffix] = given.split(',').map((part) => escapeTex(part.trim()));
      // Without a given name it is an organisation, whose name must stay in one piece.
      if (!family.trim() || !names) return `{${escapeTex(family.trim() || given.trim())}}`;
      return [escapeTex(family.trim()), ...suffix, names].join(', ');
    };
    const isDate = /^\d{4}-\d{2}-\d{2}$/.test(ref.accessed.trim());
    const verbatim = (address: string) => address.trim().replace(/[{}\\\s]/g, encodeURIComponent);
    const fields: [string, string][] = [
      ['author', ref.authors.filter((a) => a.given.trim() || a.family.trim()).map(name).join(' and ')],
      // The inner braces keep capitals as they were typed.
      ['title', `{${escapeTex(ref.title.trim() || 'Untitled')}}`],
      [ref.type === 'article' ? 'journaltitle' : ref.type === 'website' ? 'organization' : 'booktitle', escapeTex(ref.container.trim())],
      ['publisher', escapeTex(ref.publisher.trim())],
      ['year', escapeTex(ref.year.trim())],
      ['volume', escapeTex(ref.volume.trim())],
      ['number', escapeTex(ref.issue.trim())],
      ['pages', escapeTex(ref.pages.trim()).replace(/\s*(?:-(?:\{\}-)*|[–—])\s*/g, '--')],
      ['doi', verbatim(normalizeDoi(ref.doi) ?? '')],
      ['url', verbatim(ref.url)],
      [isDate ? 'urldate' : 'note', isDate ? ref.accessed.trim() : ref.accessed.trim() && `Accessed ${escapeTex(ref.accessed.trim())}`],
      ['keywords', escapeTex(ref.tags.join(', '))],
    ];
    const lines = fields.filter(([, value]) => value).map(([field, value]) => `  ${field} = {${value}},\n`);
    return `@${chapter ? 'incollection' : ENTRY_TYPES[ref.type]}{${key},\n${lines.join('')}}\n`;
  });
  return { text: entries.join('\n'), keys };
}
