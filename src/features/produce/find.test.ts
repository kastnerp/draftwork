// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { afterEach, describe, expect, it } from 'vitest';
import { bold, br, cite, comment, lines, p, rewrite, rewrites, stateOf, t, topic } from '../../core/__tests__/helpers';
import { draftExtensions } from '../../editor/extensions';
import { Find, findMatches, findState, replaceAll, replaceMatch, setFind, stepFind } from './find';

let editor: Editor;
afterEach(() => editor?.destroy());

function open(...content: Node[]) {
  editor = new Editor({ element: document.createElement('div'), extensions: [...draftExtensions(), Find], content: stateOf(...content).doc.toJSON() });
  // jsdom has no layout, so it lacks this method.
  Element.prototype.scrollIntoView = () => {};
  return editor.view;
}
const found = (query: string, matchCase = false) =>
  findMatches(editor.state.doc, query, matchCase).map(({ from, to }) => editor.state.doc.textBetween(from, to));
const search = (query: string) => editor.view.dispatch(setFind(editor.state, { query, near: 0 }));
const marks = () => [...editor.view.dom.querySelectorAll('.find-match')].map((el) => el.textContent);

describe('findMatches', () => {
  it('finds text across formatting, in topics, and by case when asked', () => {
    open(topic('t', 'Cats'), p('a', 'One c', t('at', bold), '. Cat.'));
    expect(found('cat')).toEqual(['Cat', 'cat', 'Cat']);
    expect(found('Cat', true)).toEqual(['Cat', 'Cat']);
    expect(found('')).toEqual([]);
  });

  it('keeps positions right after citations, line breaks and letters that change length in lower case', () => {
    open(p('a', 'İİ', cite('x'), 'one', br(), 'two (a+b) two'));
    expect(found('two')).toEqual(['two', 'two']);
    expect(found('(a+b)')).toEqual(['(a+b)']);
    expect(found('one')).toEqual(['one']);
  });
});

describe('replace', () => {
  it('goes on after each replacement, also when the new text holds the query', () => {
    const view = open(p('a', 'cat cat dog cat'));
    search('cat');
    expect(marks()).toEqual(['cat', 'cat', 'cat']);
    view.dispatch(replaceMatch(view.state, 'cats')!);
    view.dispatch(replaceMatch(view.state, 'cats')!);
    expect(editor.getText()).toBe('cats cats dog cat');
    expect(findState(view.state).current).toBe(2);
    stepFind(view, 1);
    expect(findState(view.state).current).toBe(0);
  });

  it('replaces all as one undo step and keeps formatting, comments and variants', () => {
    const view = open(p('a', 'A cat. ', t('My cat', rewrite('r', ['My cat.', 'Mine.'])), t('.', rewrite('r', ['My cat.', 'Mine.'])), ' ', t('cat', bold, comment('c'))));
    search('cat');
    view.dispatch(replaceAll(view.state, 'dog')!);
    expect(lines(view.state)).toEqual(['A dog. My dog. dog']);
    expect(rewrites(view.state)).toMatchObject([{ id: 'r', text: 'My dog.' }]);
    expect(view.state.doc.firstChild!.lastChild!.marks.map((m) => m.type.name).sort()).toEqual(['bold', 'comment']);
    expect(findState(view.state).matches).toEqual([]);
    editor.commands.undo();
    expect(lines(view.state)).toEqual(['A cat. My cat. cat']);
  });

  it('deletes when the new text is empty, and does nothing without a match', () => {
    const view = open(p('a', 'cat cat'));
    search('cat ');
    view.dispatch(replaceAll(view.state, '')!);
    expect(lines(view.state)).toEqual(['cat']);
    search('x');
    expect(replaceMatch(view.state, 'y')).toBeNull();
    expect(replaceAll(view.state, 'y')).toBeNull();
  });
});
