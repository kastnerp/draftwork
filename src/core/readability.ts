import type { Node } from '@tiptap/pm/model';
import { blockText } from './blocks';
import { splitSentences, type Range } from './segment';
import { sentenceBlocks } from './sentences';
import { countWords } from './stats';
import { IRREGULAR_PARTICIPLES, NOT_ADVERBS, NOT_PASSIVE, QUALIFIERS, SIMPLER } from './wording';

export type IssueKind = 'veryHard' | 'hard' | 'weak' | 'simpler';

export interface Issue extends Range {
  kind: IssueKind;
  text: string;
  /** What it is, for example "Passive voice". */
  note: string;
  /** Shorter wording that can take its place. */
  fix?: string;
}

export interface Readability {
  /** School grade needed to follow the text, or null without any words. */
  grade: number | null;
  /** In document order. */
  issues: Issue[];
}

interface Facts {
  words: number;
  letters: number;
  sentences: (Range & { words: number; grade: number })[];
  wording: Issue[];
}

/** Shorter sentences are never called hard, however long their words are. */
const MIN_WORDS = 14;
/** Grades above the target at which hard becomes very hard. */
const VERY_HARD = 4;

/** Automated Readability Index (Senter and Smith, 1967). */
const ari = (letters: number, words: number, sentences: number) =>
  Math.max(1, Math.round(4.71 * (letters / words) + 0.5 * (words / sentences) - 21.43));

// \b only knows ASCII letters. A hyphen counts as part of the word: "newly-built".
const phrase = (options: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}'’-])(?:${options.join('|').replaceAll(' ', '\\s+')})(?![\\p{L}\\p{N}-])`, 'giu');

const SIMPLER_PATTERN = phrase([...SIMPLER.keys()].sort((a, b) => b.length - a.length));
const QUALIFIER_PATTERN = phrase(QUALIFIERS);
const ADVERB_PATTERN = phrase(['\\p{L}{2,}ly']);
const PASSIVE_PATTERN = phrase([
  "(?:am|is|are|was|were|be|been|being|(?:is|are|was|were)n['’]t)(?: (?:not|also|often|never|always|still|now|then|being|been|\\p{L}+ly))* (\\p{L}+)",
]);

const isParticiple = (word: string) => IRREGULAR_PARTICIPLES.has(word) || (/..ed$/.test(word) && !/eed$/.test(word) && !NOT_PASSIVE.has(word));

function findWording(text: string, sentences: Range[]): Issue[] {
  const issues: Issue[] = [];
  const add = (match: RegExpExecArray, kind: IssueKind, note: string, fix?: string) =>
    issues.push({ from: match.index, to: match.index + match[0].length, kind, text: match[0], note, fix });

  for (const match of text.matchAll(SIMPLER_PATTERN)) {
    const fix = SIMPLER.get(match[0].toLowerCase().replace(/\s+/g, ' '))!;
    add(match, 'simpler', 'Simpler wording', /^\p{Lu}/u.test(match[0]) ? fix[0].toUpperCase() + fix.slice(1) : fix);
  }
  const simpler = [...issues];
  for (const match of text.matchAll(QUALIFIER_PATTERN)) add(match, 'weak', 'Qualifier');
  for (const match of text.matchAll(PASSIVE_PATTERN)) if (isParticiple(match[1].toLowerCase())) add(match, 'weak', 'Passive voice');
  for (const match of text.matchAll(ADVERB_PATTERN)) {
    const { index, 0: word } = match;
    const isName = /^\p{Lu}/u.test(word) && !sentences.some((s) => s.from === index);
    if (isName || NOT_ADVERBS.has(word.toLowerCase()) || simpler.some((s) => index >= s.from && index < s.to)) continue;
    add(match, 'weak', 'Adverb');
  }
  return issues;
}

// Block nodes are immutable, so an edit only checks the paragraph it touched.
const cache = new WeakMap<Node, Facts>();

function factsOf(block: Node): Facts {
  const cached = cache.get(block);
  if (cached) return cached;
  const text = blockText(block);
  const facts: Facts = { words: 0, letters: 0, sentences: [], wording: [] };
  // Not the units of `sentenceBlocks`: a rewritten passage is one unit even when it holds several sentences.
  for (const { from, to } of splitSentences(text)) {
    const sentence = text.slice(from, to);
    const words = countWords(sentence);
    if (!words) continue;
    const letters = sentence.match(/[\p{L}\p{N}]/gu)!.length;
    facts.words += words;
    facts.letters += letters;
    facts.sentences.push({ from, to, words, grade: ari(letters, words, 1) });
  }
  facts.wording = findWording(text, facts.sentences);
  cache.set(block, facts);
  return facts;
}

/** Checks every paragraph against the highest school grade the writer aims for. Headings are left out. */
export function readability(doc: Node, target: number): Readability {
  let [words, letters, sentences] = [0, 0, 0];
  const issues: Issue[] = [];
  for (const { type, node, pos } of sentenceBlocks(doc)) {
    if (type === 'heading') continue;
    const facts = factsOf(node);
    words += facts.words;
    letters += facts.letters;
    sentences += facts.sentences.length;
    const found: Issue[] = [...facts.wording];
    for (const { from, to, words, grade } of facts.sentences) {
      if (words < MIN_WORDS || grade <= target) continue;
      const kind = grade > target + VERY_HARD ? 'veryHard' : 'hard';
      const text = node.textBetween(from, to);
      found.push({ from, to, kind, text, note: `${kind === 'hard' ? 'Hard' : 'Very hard'} to read: ${words} words, grade ${grade}` });
    }
    found.sort((a, b) => a.from - b.from || b.to - a.to);
    for (const issue of found) issues.push({ ...issue, from: pos + 1 + issue.from, to: pos + 1 + issue.to });
  }
  return { grade: words ? ari(letters, words, sentences) : null, issues };
}
