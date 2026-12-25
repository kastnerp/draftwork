import type { Sentence, SentenceBlock } from '../../core/sentences';

export type Filter = 'all' | 'rewritten' | 'review';

export const matches = (filter: Filter, s: Sentence): boolean => (filter === 'rewritten' ? s.rewrite !== null : filter === 'review' ? s.review : true);

/** Paragraphs with only the sentences the filter lets through; paragraphs left empty are dropped. */
export function filterBlocks(blocks: SentenceBlock[], filter: Filter): SentenceBlock[] {
  return blocks.map((b) => ({ ...b, sentences: b.sentences.filter((s) => matches(filter, s)) })).filter((b) => b.sentences.length);
}

/** The next (1) or previous (-1) listed sentence, counted from a position in the document. */
export function stepFrom(list: Sentence[], from: number, by: 1 | -1): Sentence | undefined {
  return by === 1 ? list.find((s) => s.from > from) : list.findLast((s) => s.from < from);
}
