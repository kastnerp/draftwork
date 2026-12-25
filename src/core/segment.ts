import { ATOM } from './blocks';

export interface Range {
  from: number;
  to: number;
}

const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

/** Always followed by more of the same sentence. */
const TITLES = new Set(
  'dr mr mrs ms mx prof st mt rev hon gen col capt lt sgt sen rep gov pres messrs e.g i.e cf vs v viz ca approx'.split(' '),
);
/** An abbreviation only in front of a number: "p. 4", but "He said no. Then". */
const BEFORE_NUMBER = new Set(
  'no nos p pp vol vols ch chap sec fig figs eq eqs art para jan feb mar apr jun jul aug sep sept oct nov dec'.split(' '),
);
/** Words that show a capital letter begins a new sentence, not a surname after an initial. */
const STARTERS = new Set(
  'the a an it its he she we they you i this that these those there here his her our their my your in on at by for from with as if when while where after before because although though however but and or so yet not no then thus what who why how is are was were do does did'.split(' '),
);

const INITIALS = /^(\p{Lu}\.)+$/u;

function continuesInto(left: string, right: string): boolean {
  if (/^\s*\p{Ll}/u.test(right)) return true;
  if (/^\s*\(?\d+[.)]\s*$/.test(left)) return true;

  const words = left.trimEnd().split(/\s+/);
  const last = words[words.length - 1].replace(/^[("'“‘[\u2060]+/, '');
  if (!last.endsWith('.')) return false;
  const previous = words[words.length - 2]?.toLowerCase();
  const bare = last.slice(0, -1).toLowerCase();

  if (TITLES.has(bare)) return true;
  if (BEFORE_NUMBER.has(bare)) return /^\s*\d/.test(right);
  if (bare === 'al' && previous === 'et') return !/^\s*["“'‘]?\p{Lu}/u.test(right);
  if (INITIALS.test(last)) {
    const next = right.match(/^\s*(\p{Lu}[\p{L}'’]*)/u)?.[1];
    if (!next || STARTERS.has(next.toLowerCase())) return false;
    // "So did I. John left." is two sentences; "I. Newton" and "J. I. Smith" are not.
    return last !== 'I.' || !previous || INITIALS.test(words[words.length - 2]);
  }
  return false;
}

/** True when `at` falls inside a quotation that closes later in the same block. */
function insideQuote(text: string, at: number): boolean {
  let curly = 0;
  let straight = 0;
  for (let i = 0; i < at; i++) {
    if (text[i] === '“') curly++;
    else if (text[i] === '”') curly = Math.max(0, curly - 1);
    else if (text[i] === '"') straight++;
  }
  if (curly > 0 && text.indexOf('”', at) >= 0) return true;
  if (straight % 2 === 0) return false;
  let rest = 0;
  for (let i = at; i < text.length; i++) if (text[i] === '"') rest++;
  // An odd total is an inch mark or a typo, so it says nothing about quotations.
  return rest % 2 === 1;
}

export function trimRange(text: string, from: number, to: number): Range {
  while (from < to && /\s/.test(text[from])) from++;
  while (to > from && /\s/.test(text[to - 1])) to--;
  return { from, to };
}

/** Sentence ranges in block text, without the whitespace between them. */
export function splitSentences(text: string): Range[] {
  // WORD JOINER is invisible to the segmenter, so "end.[note] Next" still breaks after the note.
  const plain = text.replaceAll(ATOM, '\u2060').replaceAll('\n', ' ');
  const segments = [...segmenter.segment(plain)];
  const ranges: Range[] = [];
  let start = 0;
  segments.forEach(({ segment, index }, i) => {
    const end = index + segment.length;
    const more = i < segments.length - 1;
    if (more && (continuesInto(plain.slice(start, end), plain.slice(end)) || insideQuote(plain, end))) return;
    const range = trimRange(text, start, end);
    if (range.to > range.from) ranges.push(range);
    start = end;
  });
  return ranges;
}
