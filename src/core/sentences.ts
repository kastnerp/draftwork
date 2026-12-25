import { Fragment, type Mark, type Node } from '@tiptap/pm/model';
import { blockText, findBlock } from './blocks';
import { splitSentences, trimRange, type Range } from './segment';

/** Inline ProseMirror JSON, the storage form of a variant. */
export type InlineJSON = Array<Record<string, unknown>>;

export interface RewriteAttrs {
  id: string;
  /**
   * One entry per variant. The entry at `selected` is only the text as it was when last chosen:
   * the live text is in the document. Read variants with `variantsOf`, never from here.
   */
  variants: InlineJSON[];
  selected: number;
}

/** Halves of a split passage share the part of their id before "~", so joining them again restores one passage. */
export const lineage = (id: string) => id.split('~')[0];

/** Whether data from the clipboard or a file has this form. `parseInline` checks what is inside a variant. */
export function isRewrite(value: Record<string, unknown> | null): value is Record<string, unknown> & RewriteAttrs {
  const { id, variants, selected } = value ?? {};
  return (
    typeof id === 'string' &&
    id !== '' &&
    Array.isArray(variants) &&
    variants.length > 1 &&
    variants.every((v) => Array.isArray(v) && v.every((node) => typeof node?.type === 'string')) &&
    Number.isInteger(selected) &&
    (selected as number) in variants
  );
}

/**
 * The unit every tool works on: one sentence, or one rewritten passage. A passage under a rewrite
 * mark is always exactly one unit, even when its chosen variant holds several sentences.
 */
export interface Sentence {
  /** Stable within one version of the document. Use as a React key or drag id. */
  key: string;
  blockId: string;
  index: number;
  /** Absolute document positions, without surrounding whitespace. */
  from: number;
  to: number;
  /** Plain text; citations and footnotes are left out. */
  text: string;
  content: Fragment;
  rewrite: RewriteAttrs | null;
  review: boolean;
}

export interface SentenceBlock {
  id: string;
  /** Node type name: paragraph or heading. */
  type: string;
  pos: number;
  node: Node;
  sentences: Sentence[];
}

export interface RewriteRun extends Range {
  mark: Mark;
}

/** Contiguous stretches of one rewrite id, as offsets into the block. */
export function rewriteRuns(block: Node): RewriteRun[] {
  const runs: RewriteRun[] = [];
  block.forEach((child, offset) => {
    const mark = child.marks.find((m) => m.type.name === 'rewrite');
    if (!mark) return;
    const last = runs[runs.length - 1];
    if (last && last.to === offset && last.mark.attrs.id === mark.attrs.id) last.to = offset + child.nodeSize;
    else runs.push({ from: offset, to: offset + child.nodeSize, mark });
  });
  return runs;
}

interface Unit extends Range {
  text: string;
  content: Fragment;
  rewrite: RewriteAttrs | null;
  review: boolean;
}

// Block nodes are immutable, so an edit only re-segments the block it touched.
const cache = new WeakMap<Node, Unit[]>();

function unitsOf(block: Node): Unit[] {
  const cached = cache.get(block);
  if (cached) return cached;

  const text = blockText(block);
  const runs = rewriteRuns(block);
  const sentences = block.type.name === 'heading' ? [trimRange(text, 0, text.length)] : splitSentences(text);

  const cuts = new Set<number>();
  for (const { from, to } of sentences) cuts.add(from).add(to);
  for (const cut of cuts) if (runs.some((r) => cut > r.from && cut < r.to)) cuts.delete(cut);
  for (const { from, to } of runs) cuts.add(from).add(to);
  const edges = [...cuts].sort((a, b) => a - b);

  const units: Unit[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const { from, to } = trimRange(text, edges[i], edges[i + 1]);
    if (from === to) continue;
    const content = block.content.cut(from, to);
    const run = runs.find((r) => from >= r.from && to <= r.to);
    let review = false;
    content.forEach((n) => (review ||= n.marks.some((m) => m.type.name === 'review')));
    units.push({
      from,
      to,
      text: content.textBetween(0, content.size, '', (n) => (n.type.name === 'hardBreak' ? ' ' : '')),
      content,
      rewrite: run ? (run.mark.attrs as RewriteAttrs) : null,
      review,
    });
  }
  cache.set(block, units);
  return units;
}

function toBlock(node: Node, pos: number): SentenceBlock {
  const id = node.attrs.id as string;
  return {
    id,
    type: node.type.name,
    pos,
    node,
    sentences: unitsOf(node).map((unit, index) => ({
      ...unit,
      key: `${id}:${index}`,
      blockId: id,
      index,
      from: pos + 1 + unit.from,
      to: pos + 1 + unit.to,
    })),
  };
}

const holdsSentences = (node: Node) => node.isTextblock && node.type.name !== 'outlineTopic';

/** Every paragraph and heading in document order, including those inside lists and quotes. Topics are left out. */
export function sentenceBlocks(doc: Node): SentenceBlock[] {
  const blocks: SentenceBlock[] = [];
  doc.descendants((node, pos) => {
    if (holdsSentences(node)) blocks.push(toBlock(node, pos));
    return !node.isTextblock;
  });
  return blocks;
}

/** The sentence at a document position; between two sentences, the one before it. */
export function sentenceAt(doc: Node, pos: number): Sentence | null {
  const $pos = doc.resolve(Math.min(Math.max(pos, 0), doc.content.size));
  if (!holdsSentences($pos.parent)) return null;
  const { sentences } = toBlock($pos.parent, $pos.before());
  return sentences.findLast((s) => s.from <= pos) ?? sentences[0] ?? null;
}

export function findRewrite(doc: Node, id: string): Sentence | null {
  for (const block of sentenceBlocks(doc)) {
    const hit = block.sentences.find((s) => s.rewrite?.id === id);
    if (hit) return hit;
  }
  return null;
}

/** The same sentence in the current document, or null when it changed since `sentence` was read. */
export function refreshSentence(doc: Node, sentence: Sentence): Sentence | null {
  if (sentence.rewrite) return findRewrite(doc, sentence.rewrite.id);
  const block = findBlock(doc, sentence.blockId);
  const now = block && holdsSentences(block.node) ? toBlock(block.node, block.pos).sentences[sentence.index] : undefined;
  return now && now.content.eq(sentence.content) ? now : null;
}
