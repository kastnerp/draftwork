import { undo } from '@tiptap/pm/history';
import { describe, expect, it } from 'vitest';
import { h, ids, image, li, lines, p, run, sentence, stateOf, topic, ul, undoAll } from '../../core/__tests__/helpers';
import { getSections } from '../../core/outline';
import { blockPlaces, cardSections, moveOp, movingBlocks, movingSentences, sectionPlaces, sentencePlaces, type Place } from './places';

const doc = () =>
  stateOf(p('x', 'X1.'), topic('t', 'One'), p('a', 'A1. A2.'), ul('u', li('i', p('l', 'L1.'))), p('b', 'B1.'), topic('e', 'Empty'), topic('v'), h('h', 'Title'));
const placesIn = (state = doc()) => sentencePlaces(cardSections(state.doc));
const named = (places: Iterable<Place>, label: string) => [...places].find((x) => x.label === label)!;
const moveSentence = (name: string, label: string) =>
  run(doc(), moveOp(movingSentences([sentence(doc(), name)]), named(placesIn(), label)));

describe('places for sentences', () => {
  it('lists every place once, in reading order', () => {
    const places = placesIn();
    expect(places.map((x) => x.label)).toEqual([
      'New paragraph before “X1.”',
      'Before “X1.”',
      'After “X1.”',
      'New paragraph after “X1.”',
      'New paragraph under “One”',
      'Before “A1.”',
      'After “A1.”',
      'After “A2.”',
      'New paragraph after “A1. A2.”',
      'Before “L1.”',
      'After “L1.”',
      'New paragraph before “B1.”',
      'Before “B1.”',
      'After “B1.”',
      'New paragraph after “B1.”',
      'New paragraph under “Empty”',
      'New paragraph under an untitled topic',
      'New paragraph after “Title”',
    ]);
    expect(new Set(places.map((x) => x.id)).size).toBe(places.length);
  });

  it('makes a plain paragraph, not a list item, between a list and a paragraph', () => {
    const state = moveSentence('X1.', 'New paragraph before “B1.”');
    expect(ids(state)).toEqual(['t', 'a', 'u', 'i', 'l', 'x', 'b', 'e', 'v', 'h']);
  });

  it('reaches a topic that has no paragraph yet, in one undo step', () => {
    const state = moveSentence('A2.', 'New paragraph under “Empty”');
    expect(getSections(state.doc).find((s) => s.topicId === 'e')!.items.map((i) => i.text)).toEqual(['A2.']);
    expect(lines(state)).toEqual(['X1.', 'A1.', 'L1.', 'B1.', 'A2.', 'Title']);
    expect(state.doc.textBetween(state.selection.from, state.selection.from + 3)).toBe('A2.');
    expect(undoAll(state, undo).doc.eq(doc().doc)).toBe(true);
  });

  it('keeps the id of a paragraph that goes under a topic as a whole', () => {
    expect(ids(moveSentence('B1.', 'New paragraph under “Empty”'))).toEqual(['x', 't', 'a', 'u', 'i', 'l', 'e', 'b', 'v', 'h']);
  });

  it('is null when the paragraph is already first under the topic', () => {
    const state = stateOf(topic('t', 'One'), p('a', 'A1.'));
    expect(moveOp(movingSentences([sentence(state, 'A1.')]), placesIn(state)[0])(state)).toBeNull();
  });
});

describe('an essay with pictures', () => {
  it('has places around a picture, also when nothing else is above the first topic', () => {
    const state = stateOf(image('i', 'A map'), topic('t', 'One'), p('a', 'A1.'));
    expect(placesIn(state)[0].label).toBe('New paragraph under “One”');
    const places = blockPlaces(getSections(state.doc));
    expect([...places.values()].map((x) => x.label)).toContain('After “A map”');
    const moved = run(state, moveOp(movingBlocks(getSections(state.doc)[0].items), places.get('after:a')!));
    expect(ids(moved)).toEqual(['t', 'a', 'i']);
  });
});

describe('places for paragraphs and sections', () => {
  it('moves blocks to the top, under a topic and after a block', () => {
    const sections = getSections(doc().doc);
    const places = [...blockPlaces(sections).values()];
    const b = movingBlocks(sections[1].items.slice(2));
    const order = (label: string) => run(doc(), moveOp(b, named(places, label))).doc.content.content.map((n) => n.attrs.id);
    expect(order('At the top')).toEqual(['b', 'x', 't', 'a', 'u', 'e', 'v', 'h']);
    expect(order('First under “Empty”')).toEqual(['x', 't', 'a', 'u', 'e', 'b', 'v', 'h']);
    expect(order('After “Title”')).toEqual(['x', 't', 'a', 'u', 'e', 'v', 'h', 'b']);
  });

  it('moves a section with its text, and never mixes kinds', () => {
    const sections = getSections(doc().doc);
    const places = sectionPlaces(sections);
    const moving = { kind: 'section', topicId: 't', label: '' } as const;
    expect(places.map((x) => x.label)).toEqual(['Before “One”', 'Before “Empty”', 'Before an untitled topic', 'At the end']);
    const state = run(doc(), moveOp(moving, places[3]));
    expect(state.doc.content.content.map((n) => n.attrs.id)).toEqual(['x', 'e', 'v', 'h', 't', 'a', 'u', 'b']);
    expect(moveOp(moving, places[1])(doc())).toBeNull();
    expect(moveOp(movingBlocks(sections[0].items), places[3])(doc())).toBeNull();
  });
});
