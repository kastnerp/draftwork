import { Fragment, type Node, type Schema } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { blockText, changed, coreTr, joinFragments } from './blocks';
import { newId } from './id';
import { withoutUnsafeLinks } from './links';
import { replaceSentences } from './moves';
import { trimRange } from './segment';
import { lineage, refreshSentence, rewriteRuns, sentenceBlocks, type InlineJSON, type RewriteAttrs, type Sentence } from './sentences';

/** Marks that belong to the sentence as a whole and are never stored inside a variant. */
const SENTENCE_MARKS = new Set(['rewrite', 'review']);

function mapMarks(content: Fragment, change: (node: Node) => Node['marks']): Fragment {
  const parts: Fragment[] = [];
  content.forEach((node) => parts.push(Fragment.from(node.mark(change(node)))));
  return joinFragments(parts);
}

export function variantContent(content: Fragment): InlineJSON {
  const bare = mapMarks(content, (node) => node.marks.filter((m) => !SENTENCE_MARKS.has(m.type.name)));
  return (bare.toJSON() as InlineJSON | null) ?? [];
}

/**
 * Reads variant JSON through the schema. Null when it does not fit: variants can arrive from pasted
 * or imported content, so they are not trusted.
 */
export function parseInline(schema: Schema, json: InlineJSON): Fragment | null {
  try {
    const content = withoutUnsafeLinks(Fragment.fromJSON(schema, json));
    schema.nodes.paragraph.create(null, content).check();
    return mapMarks(content, (node) => node.marks.filter((m) => !SENTENCE_MARKS.has(m.type.name)));
  } catch {
    return null;
  }
}

/** A copy for a document that may still hold the original: its rewrites get ids of their own, or both would grow together. */
export function separateRewrites(doc: Node, copy: Node): Node {
  const taken = new Map<string, string>();
  doc.descendants((node) => {
    for (const { type, attrs } of node.marks) if (type.name === 'rewrite') taken.set(lineage(attrs.id), newId());
  });
  const separate = (node: Node): Node => {
    const marks = node.marks.map((m) => {
      const id = m.type.name === 'rewrite' && taken.get(lineage(m.attrs.id));
      return id ? m.type.create({ ...m.attrs, id: m.attrs.id.replace(lineage(m.attrs.id), id) }) : m;
    });
    return (node.isText ? node : node.copy(Fragment.from(node.children.map(separate)))).mark(marks);
  };
  return separate(copy);
}

export const isBlank = (content: Fragment): boolean => {
  let blank = true;
  content.forEach((n) => (blank &&= n.type.name === 'hardBreak' || (n.isText && !n.text!.trim())));
  return blank;
};

/** All variants of a sentence, with the live document text in the selected place. */
export function variantsOf(sentence: Sentence): InlineJSON[] {
  const live = variantContent(sentence.content);
  return sentence.rewrite ? sentence.rewrite.variants.map((v, i) => (i === sentence.rewrite!.selected ? live : v)) : [live];
}

function setAttrs(tr: Transaction, from: number, to: number, attrs: RewriteAttrs): Transaction {
  return tr.addMark(from, to, tr.doc.type.schema.marks.rewrite.create({ ...attrs }));
}

/** Content as it goes in the place of a sentence: without outer whitespace, and with the sentence's review mark. */
function markedAs({ schema }: EditorState, s: Sentence, content: Fragment, attrs: RewriteAttrs | null): Fragment {
  const { rewrite, review } = schema.marks;
  const { from, to } = trimRange(blockText(content), 0, content.size);
  return mapMarks(content.cut(from, to), (node) => {
    let marks = node.marks;
    if (s.review) marks = review.create().addToSet(marks);
    if (attrs) marks = rewrite.create({ ...attrs }).addToSet(marks);
    return marks;
  });
}

function replaceText(state: EditorState, s: Sentence, content: Fragment, attrs: RewriteAttrs | null): Transaction {
  const tr = coreTr(state).replaceWith(s.from, s.to, markedAs(state, s, content, attrs));
  return tr.setSelection(TextSelection.create(tr.doc, s.from));
}

/** Adds a variant after the others: a copy of the current text, or a blank one. The choice does not change. */
export function addVariant(state: EditorState, sentence: Sentence, copy: boolean): Transaction | null {
  const s = refreshSentence(state.doc, sentence);
  if (!s) return null;
  const variants = variantsOf(s);
  return setAttrs(coreTr(state), s.from, s.to, {
    id: s.rewrite?.id ?? newId(),
    variants: [...variants, copy ? variantContent(s.content) : []],
    selected: s.rewrite?.selected ?? 0,
  });
}

/**
 * Adds suggested wordings after the others, without those it already has. They are plain text, so citations
 * go before the closing punctuation and footnotes to the end. The choice does not change.
 */
export function addWordings(state: EditorState, sentence: Sentence, wordings: string[]): Transaction | null {
  const s = refreshSentence(state.doc, sentence);
  if (!s) return null;
  const kept = (type: string) => variantContent(s.content).filter((n) => n.type === type);
  const [citations, footnotes] = [kept('citation'), kept('footnote')];
  const variants = variantsOf(s);
  for (const wording of new Set(wordings.map((w) => w.replace(/\s+/g, ' ').trim()))) {
    if (!wording || wording === s.text.trim()) continue;
    const [, words, end] = /^(.*?)([.!?…]*)$/.exec(wording)!;
    const parts = citations.length ? [`${words} `, ...citations, end] : [wording];
    const variant = [...parts, ...footnotes].flatMap((n) => (typeof n !== 'string' ? [n] : n ? [{ type: 'text', text: n }] : []));
    if (!variants.some((known) => same(known, variant))) variants.push(variant);
  }
  if (variants.length === variantsOf(s).length) return null;
  return setAttrs(coreTr(state), s.from, s.to, { id: s.rewrite?.id ?? newId(), variants, selected: s.rewrite?.selected ?? 0 });
}

/**
 * Changes the text of one variant. For the chosen variant this edits the document, which cannot hold
 * an empty sentence, so blank content returns null there.
 */
export function updateVariant(state: EditorState, sentence: Sentence, index: number, json: InlineJSON): Transaction | null {
  const s = refreshSentence(state.doc, sentence);
  const content = parseInline(state.schema, json);
  if (!s || !content) return null;
  const variants = variantsOf(s);
  if (!(index in variants)) return null;
  const isLive = !s.rewrite || index === s.rewrite.selected;
  variants[index] = variantContent(content);
  const attrs = s.rewrite && { ...s.rewrite, variants };
  if (isLive) return isBlank(content) ? null : changed(replaceText(state, s, content, attrs));
  return changed(setAttrs(coreTr(state), s.from, s.to, attrs!));
}

const same = (a: InlineJSON, b: InlineJSON) => JSON.stringify(a) === JSON.stringify(b);

/** The other parts of a sentence that was split, as far as they offer this variant too. */
function otherHalves(doc: Node, s: Sentence, variant: InlineJSON): Sentence[] {
  return sentenceBlocks(doc)
    .flatMap((b) => b.sentences)
    .filter(
      ({ key, rewrite }) =>
        rewrite &&
        key !== s.key &&
        lineage(rewrite.id) === lineage(s.rewrite!.id) &&
        rewrite.variants.some((v, i) => i !== rewrite.selected && same(v, variant)),
    );
}

/**
 * Puts a variant into the document. A blank variant cannot be chosen. In a sentence that was split, a
 * variant from before the split replaces every half, and the text of the halves together becomes the
 * variant that was chosen until now.
 */
export function selectVariant(state: EditorState, sentence: Sentence, index: number): Transaction | null {
  const s = refreshSentence(state.doc, sentence);
  if (!s?.rewrite || index === s.rewrite.selected) return null;
  const variants = variantsOf(s);
  const content = variants[index] && parseInline(state.schema, variants[index]);
  if (!content || isBlank(content)) return null;
  const others = otherHalves(state.doc, s, variants[index]);
  variants[index] = variantContent(content);
  const attrs = { id: s.rewrite.id, variants, selected: index };
  if (!others.length) return replaceText(state, s, content, attrs);

  const space = Fragment.from(state.schema.text(' '));
  const parts = [...others, s].sort((a, b) => a.from - b.from);
  variants[s.rewrite.selected] = variantContent(joinFragments(parts.flatMap((part, i) => (i ? [space, part.content] : [part.content]))));
  // What was written for one half only is kept as well.
  for (const { rewrite } of others) {
    variants.push(...rewrite!.variants.filter((v, i) => i !== rewrite!.selected && !variants.some((known) => same(known, v))));
  }
  return replaceSentences(state, others, s, markedAs(state, s, content, attrs));
}

/**
 * Drops one variant. Dropping the chosen one falls back to the nearest variant with text, and is
 * refused when there is none. A sentence left with one variant is no longer a rewrite.
 */
export function removeVariant(state: EditorState, sentence: Sentence, index: number): Transaction | null {
  const s = refreshSentence(state.doc, sentence);
  if (!s?.rewrite || !(index in s.rewrite.variants)) return null;
  const { id, selected } = s.rewrite;
  const variants = variantsOf(s);
  const rest = variants.filter((_, i) => i !== index);

  if (index !== selected) {
    if (rest.length < 2) return acceptRewrite(state, s);
    return setAttrs(coreTr(state), s.from, s.to, { id, variants: rest, selected: selected - (index < selected ? 1 : 0) });
  }
  const order = [...rest.keys()].sort((a, b) => Math.abs(a - index) - Math.abs(b - index));
  for (const next of order) {
    const content = parseInline(state.schema, rest[next]);
    if (content && !isBlank(content)) {
      return replaceText(state, s, content, rest.length < 2 ? null : { id, variants: rest, selected: next });
    }
  }
  return null;
}

/** Keeps the text in the document and drops the other variants. */
export function acceptRewrite(state: EditorState, sentence: Sentence): Transaction | null {
  const s = refreshSentence(state.doc, sentence);
  return s?.rewrite ? coreTr(state).removeMark(s.from, s.to, state.schema.marks.rewrite) : null;
}

/** Drops every unchosen variant in the document. Save a Version first. */
export function acceptAllRewrites(state: EditorState): Transaction | null {
  const tr = coreTr(state);
  state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    for (const run of rewriteRuns(node)) tr.removeMark(pos + 1 + run.from, pos + 1 + run.to, state.schema.marks.rewrite);
    return false;
  });
  return changed(tr);
}

export function setReview(state: EditorState, sentences: Sentence[], on: boolean): Transaction | null {
  const tr = coreTr(state);
  const { review } = state.schema.marks;
  for (const sentence of sentences) {
    const s = refreshSentence(state.doc, sentence);
    if (!s) continue;
    if (on) tr.addMark(s.from, s.to, review.create());
    else tr.removeMark(s.from, s.to, review);
  }
  return changed(tr);
}

/** Removes one comment's highlight wherever it is; other comments on the same text stay. */
export function removeCommentMark(state: EditorState, commentId: string): Transaction | null {
  return changed(coreTr(state).removeMark(0, state.doc.content.size, state.schema.marks.comment.create({ id: commentId })));
}

export function addCommentMark(state: EditorState, commentId: string, from: number, to: number): Transaction | null {
  return changed(coreTr(state).addMark(from, to, state.schema.marks.comment.create({ id: commentId })));
}

/** Where a comment's text is now, in document order. Empty when the text is gone. */
export function commentRanges(doc: Node): Map<string, { from: number; to: number }[]> {
  const found = new Map<string, { from: number; to: number }[]>();
  doc.descendants((node, pos) => {
    if (!node.isInline) return;
    for (const mark of node.marks) {
      if (mark.type.name !== 'comment') continue;
      const ranges = found.get(mark.attrs.id) ?? [];
      const last = ranges[ranges.length - 1];
      if (last?.to === pos) last.to = pos + node.nodeSize;
      else ranges.push({ from: pos, to: pos + node.nodeSize });
      found.set(mark.attrs.id, ranges);
    }
  });
  return found;
}
