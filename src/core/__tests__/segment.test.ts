import { describe, expect, it } from 'vitest';
import { splitSentences } from '../segment';
import { sentenceAt, sentenceBlocks } from '../sentences';
import { br, bold, cite, h, li, note, p, rewrite, sentence, stateOf, t, texts, topic, ul } from './helpers';

const split = (text: string) => splitSentences(text).map((r) => text.slice(r.from, r.to));

describe('splitSentences', () => {
  it.each([
    ['plain', ['One here.', 'Two here!', 'Three?']],
    ['titles', ['Dr. Smith met Mrs. Jones.', 'He left.']],
    ['e.g. and i.e. before a capital', ['Some cities, e.g. Paris, grew.', 'Others, i.e. Rome, did not.']],
    ['et al.', ['Smith et al. (2020) agreed.', 'So did Jones et al.', 'The rest did not.']],
    ['initials', ['J. K. Rowling met George W. Bush.', 'J.R.R. Tolkien did not.']],
    ['a letter that ends a sentence', ['We chose plan B. ', 'The other failed.'].map((s) => s.trim())],
    ['I at the end', ['So did I.', 'John left.']],
    ['decimals and numbers', ['It cost 3.14 dollars.', 'See p. 4 and Fig. 2 there.', 'He said no.', 'Then he left.']],
    ['a quote with an exclamation', ['“Stop!” he said.', 'Then he left.']],
    ['straight quotes', ['"Stop!" he said.', 'He left.']],
    ['a quotation with several sentences', ['He said, “Stop. Go now.”', 'Then he left.']],
    ['the same with straight quotes', ['He said, "Stop. Go now."', 'Then he left.']],
    ['a numbered start', ['1. Begin here.', 'Go on.']],
    ['no final stop', ['One.', 'Two']],
  ])('%s', (_name, sentences) => {
    expect(split(sentences.join(' '))).toEqual(sentences);
  });

  it('does not let a missing closing quote swallow the paragraph', () => {
    expect(split('He said, “Stop. Go now. Then he left.')).toHaveLength(3);
    expect(split('A 5" pipe. Another one.')).toHaveLength(2);
  });

  it('has nothing for blank text', () => {
    expect(split('')).toEqual([]);
    expect(split('  \n ')).toEqual([]);
  });
});

describe('sentenceBlocks', () => {
  it('keeps marks and inline atoms with their sentence', () => {
    const state = stateOf(p('a', 'One ', t('bold', bold), ' word', cite('r1'), '. Two.', note('n'), ' Three.'));
    const [{ sentences }] = sentenceBlocks(state.doc);
    expect(sentences.map((s) => s.text)).toEqual(['One bold word.', 'Two.', 'Three.']);
    expect(sentences[0].content.childCount).toBe(5);
    expect(sentences[1].content.lastChild!.type.name).toBe('footnote');
    expect(state.doc.textBetween(sentences[2].from, sentences[2].to)).toBe('Three.');
  });

  it('covers headings as one unit and lists, and leaves topics out', () => {
    const state = stateOf(topic('t', 'Plan. This.'), h('h', 'Dr. Who. A story'), ul('u', li('i', p('b', 'In a list. Yes.'))));
    expect(texts(state)).toEqual([['Dr. Who. A story'], ['In a list.', 'Yes.']]);
  });

  it('treats a rewritten passage as one unit whatever it holds', () => {
    const state = stateOf(p('a', 'One. ', t('Short. Punchy.', rewrite('r', ['Short. Punchy.', 'Long.'])), ' Two.'));
    expect(texts(state)).toEqual([['One.', 'Short. Punchy.', 'Two.']]);
    expect(sentence(state, 'Short. Punchy.').rewrite?.id).toBe('r');
  });

  it('reads a line break between sentences as space', () => {
    expect(texts(stateOf(p('a', 'One.', br(), 'Two.')))).toEqual([['One.', 'Two.']]);
  });

  it('finds the sentence at a position', () => {
    const { doc } = stateOf(topic('t', 'Plan'), p('a', 'One. Two.'));
    const [{ pos }] = sentenceBlocks(doc);
    expect([1, 5, 6, 10].map((o) => sentenceAt(doc, pos + o)?.text)).toEqual(['One.', 'One.', 'Two.', 'Two.']);
    expect(sentenceAt(doc, 2)).toBeNull();
  });
});
