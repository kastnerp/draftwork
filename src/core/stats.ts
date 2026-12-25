import type { Node } from '@tiptap/pm/model';
import { sentenceBlocks } from './sentences';

/** shortcut: words are split at whitespace, so Chinese, Japanese and Thai undercount; use a word segmenter when those matter. */
export function countWords(text: string): number {
  return text.match(/[^\s—]*[\p{L}\p{N}][^\s—]*/gu)?.length ?? 0;
}

export interface DocStats {
  words: number;
  characters: number;
  sentences: number;
  paragraphs: number;
}

/** Counts what a reader sees: outline topics, citations and footnotes are left out. */
export function docStats(doc: Node): DocStats {
  const stats: DocStats = { words: 0, characters: 0, sentences: 0, paragraphs: 0 };
  doc.descendants((node) => {
    if (!node.isTextblock) return true;
    if (node.type.name === 'outlineTopic') return false;
    const text = blockContentText(node);
    stats.words += countWords(text);
    stats.characters += text.length;
    return false;
  });
  for (const block of sentenceBlocks(doc)) {
    stats.sentences += block.sentences.length;
    if (block.type === 'paragraph' && block.sentences.length) stats.paragraphs++;
  }
  return stats;
}

/** Text of one textblock without citations and footnotes. */
export function blockContentText(block: Node): string {
  return block.textBetween(0, block.content.size, '', (n) => (n.type.name === 'hardBreak' ? ' ' : ''));
}
