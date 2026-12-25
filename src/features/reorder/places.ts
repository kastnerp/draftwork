import type { Node } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { changed, findBlock, type BlockTarget, type Op } from '../../core/blocks';
import { newId } from '../../core/id';
import { insertBlocks, moveBlocks, moveSentences, type SentenceTarget } from '../../core/moves';
import { getSections, moveSection, type OutlineItem, type Section } from '../../core/outline';
import { sentenceBlocks, type Sentence, type SentenceBlock } from '../../core/sentences';
import { shorten } from '../../ui/format';

/** What is being dragged, or moved through the "Move to" dialog. */
export type Moving = { label: string } & (
  | { kind: 'sentences'; sentences: Sentence[] }
  | { kind: 'blocks'; ids: string[] }
  | { kind: 'section'; topicId: string }
);

/** One place something can go. Only takes what has the same `kind`. */
export type Place = { id: string; label: string } & (
  | { kind: 'sentences'; target: SentenceTarget | { topicId: string } }
  | { kind: 'blocks'; target: BlockTarget }
  | { kind: 'section'; before: string | null }
);

export const quote = (text: string) => (text ? `“${shorten(text)}”` : 'an empty paragraph');
export const topicName = (title: string) => (title ? `“${shorten(title)}”` : 'an untitled topic');

const labelOf = (texts: string[], many: string) => (texts.length === 1 ? quote(texts[0]) : `${texts.length} ${many}`);

export const movingSentences = (sentences: Sentence[]): Moving => ({
  kind: 'sentences',
  sentences,
  label: labelOf(sentences.map((s) => s.text), 'sentences'),
});

export const movingBlocks = (items: OutlineItem[]): Moving => ({
  kind: 'blocks',
  ids: items.map((i) => i.id),
  label: labelOf(items.map((i) => i.text), 'paragraphs'),
});

export const moveOp =
  (moving: Moving, place: Place): Op =>
  (state) => {
    if (moving.kind === 'blocks' && place.kind === 'blocks') return moveBlocks(state, moving.ids, place.target);
    if (moving.kind === 'section' && place.kind === 'section') return moveSection(state, moving.topicId, place.before);
    if (moving.kind !== 'sentences' || place.kind !== 'sentences') return null;
    const { target } = place;
    return 'topicId' in target
      ? moveUnderTopic(state, moving.sentences, target.topicId)
      : moveSentences(state, moving.sentences, target);
  };

/** Moves sentences to a new paragraph right under a topic, which may have no paragraph to aim at yet. */
export function moveUnderTopic(state: EditorState, sentences: Sentence[], topicId: string): Transaction | null {
  const id = newId();
  const tr = insertBlocks(state, [state.schema.nodes.paragraph.create({ id })], { blockId: topicId, side: 'after' });
  const moved = tr && moveSentences(state.apply(tr), sentences, { blockId: id, index: 0 });
  if (!moved) return null;
  for (const step of moved.steps) tr.step(step);
  // A paragraph that moves as a whole keeps its id, so notes and links still find it.
  const freed = sentences.find((s) => !findBlock(tr.doc, s.blockId));
  if (freed) tr.setNodeAttribute(findBlock(tr.doc, id)!.pos, 'id', freed.blockId);
  return changed(tr.setSelection(TextSelection.create(tr.doc, moved.selection.from)));
}

/** Places for whole blocks, by id: `top`, and `after:<id>` for every topic and block. */
export function blockPlaces(sections: Section[]): Map<string, Place> {
  const places: Place[] = [];
  const first = sections[0].topicId ?? sections[0].items[0].id;
  places.push({ id: 'top', kind: 'blocks', label: 'At the top', target: { blockId: first, side: 'before' } });
  const after = (blockId: string, label: string) =>
    places.push({ id: `after:${blockId}`, kind: 'blocks', label, target: { blockId, side: 'after' } });
  for (const { topicId, title, items } of sections) {
    if (topicId) after(topicId, `First under ${topicName(title)}`);
    for (const item of items) after(item.id, `After ${quote(item.text)}`);
  }
  return new Map(places.map((p) => [p.id, p]));
}

/** Places for a whole section: in front of each topic, and at the end. */
export const sectionPlaces = (sections: Section[]): Place[] => [
  ...sections.flatMap(({ topicId, title }): Place[] =>
    topicId ? [{ id: `section:${topicId}`, kind: 'section', label: `Before ${topicName(title)}`, before: topicId }] : [],
  ),
  { id: 'section:end', kind: 'section', label: 'At the end', before: null },
];

export interface Card {
  block: SentenceBlock;
  /** In front of each sentence and behind the last one. Empty for a heading, which takes no sentences. */
  inside: Place[];
  /** A new paragraph between this card and the next. */
  after: Place;
}

export interface CardSection extends Section {
  /** A new paragraph above the first card. Null when only a picture is there. */
  lead: Place | null;
  cards: Card[];
}

export function cardSections(doc: Node): CardSection[] {
  const sections = getSections(doc);
  const all = sentenceBlocks(doc);
  const nested = (block: SentenceBlock) => doc.resolve(block.pos).depth > 0;
  const beside = (block: SentenceBlock, side: 'before' | 'after'): Place => ({
    id: `new:${side}:${block.id}`,
    kind: 'sentences',
    label: `New paragraph ${side} ${quote(textOf(block))}`,
    target: { blockId: block.id, newParagraph: side },
  });

  return sections.map((section, i) => {
    const end = sections[i + 1]?.pos ?? doc.content.size;
    const blocks = all.filter((b) => b.pos >= section.pos && b.pos < end);
    return {
      ...section,
      lead: section.topicId
        ? {
            id: `new:under:${section.topicId}`,
            kind: 'sentences',
            label: `New paragraph under ${topicName(section.title)}`,
            target: { topicId: section.topicId },
          }
        : blocks.length
          ? beside(blocks[0], 'before')
          : null,
      cards: blocks.map((block, n) => {
        const next = blocks[n + 1];
        return {
          block,
          inside: block.type === 'heading' ? [] : insidePlaces(block),
          // Between a list and a paragraph, a plain paragraph is meant and not one more list item.
          after: nested(block) && next && !nested(next) ? beside(next, 'before') : beside(block, 'after'),
        };
      }),
    };
  });
}

/** Every place for a sentence, in reading order. */
export const sentencePlaces = (sections: CardSection[]): Place[] =>
  sections.flatMap((s) => [...(s.lead ? [s.lead] : []), ...s.cards.flatMap((c) => [...c.inside, c.after])]);

const textOf = (block: SentenceBlock) => block.sentences.map((s) => s.text).join(' ');

function insidePlaces({ id, sentences }: SentenceBlock): Place[] {
  return Array.from({ length: sentences.length + 1 }, (_, index) => ({
    id: `in:${id}:${index}`,
    kind: 'sentences',
    label: index ? `After ${quote(sentences[index - 1].text)}` : sentences.length ? `Before ${quote(sentences[0].text)}` : 'In an empty paragraph',
    target: { blockId: id, index },
  }));
}
