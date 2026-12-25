import { describe, expect, it } from 'vitest';
import { normalizeLink, isSafeUrl } from '../links';
import { addTopic, deleteTopic, getSections, moveSection, renameTopic, sectionAt, sectionWords, setTopic } from '../outline';
import { countWords, docStats } from '../stats';
import { br, cite, h, image, li, note, p, run, stateOf, topic, ul } from './helpers';

const doc = () => stateOf(p('x', 'Before.'), topic('t1', 'One'), p('a', 'A.'), p('b', 'B.'), topic('t2', 'Two'), ul('u', li('i', p('l', 'L1.')), li('j', p('m', 'L2.'))), topic('t3', 'Three'));
const shape = (state: ReturnType<typeof doc>) => getSections(state.doc).map((s) => [s.title, ...s.items.map((i) => i.text)]);

describe('sections', () => {
  it('derives sections, with the text before the first topic on its own', () => {
    expect(shape(doc())).toEqual([['', 'Before.'], ['One', 'A.', 'B.'], ['Two', 'L1. · L2.'], ['Three']]);
    expect(getSections(stateOf(topic('t')).doc)).toMatchObject([{ topicId: 't', items: [] }]);
  });

  it('moves a section with everything under it', () => {
    expect(shape(run(doc(), (s) => moveSection(s, 't2', 't1')))).toEqual([['', 'Before.'], ['Two', 'L1. · L2.'], ['One', 'A.', 'B.'], ['Three']]);
    expect(shape(run(doc(), (s) => moveSection(s, 't1', null)))).toEqual([['', 'Before.'], ['Two', 'L1. · L2.'], ['Three'], ['One', 'A.', 'B.']]);
    expect(moveSection(doc(), 't1', 't2')).toBeNull();
    expect(moveSection(doc(), 't1', 't1')).toBeNull();
  });

  it('adds, renames, colours and deletes topics', () => {
    let state = run(doc(), (s) => addTopic(s, { afterBlockId: 'a', title: 'New' }));
    expect(shape(state)[1]).toEqual(['One', 'A.']);
    expect(shape(state)[2]).toEqual(['New', 'B.']);
    expect(state.selection.$from.parent.textContent).toBe('New');
    state = run(state, (s) => renameTopic(s, 't1', '  Fresh \n name '));
    expect(shape(state)[1][0]).toBe('Fresh name');
    state = run(state, (s) => setTopic(s, 't1', { color: 'blue' }));
    expect(getSections(state.doc)[1].color).toBe('blue');
    expect(shape(run(doc(), (s) => deleteTopic(s, 't2', false)))).toEqual([['', 'Before.'], ['One', 'A.', 'B.', 'L1. · L2.'], ['Three']]);
    expect(shape(run(doc(), (s) => deleteTopic(s, 't1', true)))).toEqual([['', 'Before.'], ['Two', 'L1. · L2.'], ['Three']]);
    expect(renameTopic(doc(), 'a', 'Not a topic')).toBeNull();
  });

  it('keeps what is known about a section when the section moves', () => {
    const info = { summary: 'Why it matters', stage: 'draft', keywords: ['method', 'Rome'] } as const;
    let state = run(doc(), (s) => setTopic(s, 't2', { ...info, keywords: [...info.keywords] }));
    state = run(state, (s) => moveSection(s, 't2', 't1'));
    expect(getSections(state.doc)[1]).toMatchObject({ topicId: 't2', color: 'slate', ...info });
    expect(setTopic(state, 'a', { summary: 'Not a topic' })).toBeNull();
    expect(setTopic(state, 't2', { stage: 'draft' })).toBeNull();
  });

  it('counts the words of a section, in lists too and without its title, notes and captions', () => {
    const state = stateOf(topic('t', 'A long title'), p('a', 'One two.', note('hidden')), ul('u', li('i', p('l', 'Three')), li('j', p('m', 'four'))), image('g', 'A caption'));
    expect(getSections(state.doc).map(sectionWords)).toEqual([4]);
    expect(getSections(state.doc)[0].items.at(-1)!.text).toBe('A caption');
  });

  it('puts the first topic of an empty essay above the empty paragraph', () => {
    expect(getSections(run(stateOf(p('a')), (s) => addTopic(s)).doc)).toHaveLength(1);
  });

  it('knows which section a position is in', () => {
    const { doc: d } = doc();
    expect(sectionAt(d, 1)?.topicId).toBeNull();
    expect(sectionAt(d, d.content.size)?.topicId).toBe('t3');
  });
});

describe('stats', () => {
  it('counts what a reader sees', () => {
    const state = stateOf(topic('t', 'Not counted here'), h('h', 'A title'), p('a', 'One two.', cite('r'), ' Three', br(), 'four.', note('hidden words')), p('e'));
    expect(docStats(state.doc)).toEqual({ words: 6, characters: 27, sentences: 3, paragraphs: 1 });
  });

  it('counts words like a word processor', () => {
    expect(countWords('It’s a well-known 3.14 — really—yes & no.')).toBe(7);
    expect(countWords(' ')).toBe(0);
  });
});

describe('links', () => {
  it('allows only http, https and mailto', () => {
    expect(['http://a.b', 'https://a.b', 'mailto:a@b.c'].every(isSafeUrl)).toBe(true);
    expect(['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///x', '/relative', '', null].some(isSafeUrl)).toBe(false);
  });

  it('completes what a person types', () => {
    expect(normalizeLink(' example.com/a ')).toBe('https://example.com/a');
    expect(normalizeLink('a@example.com')).toBe('mailto:a@example.com');
    expect(normalizeLink('example.com:8080/x')).toBe('https://example.com:8080/x');
    expect(['javascript:alert(1)', 'data:x', 'word', ''].map(normalizeLink)).toEqual([null, null, null, null]);
  });
});
