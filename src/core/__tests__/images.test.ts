import { NodeSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { topBlock } from '../blocks';
import { insertImages, setImageText } from '../images';
import { caretInBlock } from '../outline';
import { cursor, ids, image, li, p, run, stateOf, topic, ul } from './helpers';

const kinds = (state: ReturnType<typeof stateOf>) => state.doc.children.map((n) => n.attrs.imageId ?? n.textContent);

describe('pictures', () => {
  it('go below the block of the cursor, a whole list included', () => {
    const state = stateOf(ul('u', li('i', p('l', 'Item'))), p('b', 'After'));
    expect(kinds(run(state, (s) => insertImages(s, ['one', 'two'], 'l')))).toEqual(['Item', 'one', 'two', 'After']);
  });

  it('take the place of an empty paragraph, and leave one to write on', () => {
    expect(kinds(run(stateOf(p('a', 'Text'), p('b')), (s) => insertImages(s, ['one'], 'b')))).toEqual(['Text', 'one', '']);
    expect(kinds(run(stateOf(p('a', 'Text')), (s) => insertImages(s, ['one'], null)))).toEqual(['Text', 'one', '']);
    expect(insertImages(stateOf(p('a')), [], null)).toBeNull();
  });

  it('put the cursor in the text below the last one, or leave it alone', () => {
    const above = (state: ReturnType<typeof stateOf>) => state.doc.childBefore(state.selection.$from.before(1)).node?.attrs.imageId;
    const insert = (state: ReturnType<typeof stateOf>, stay?: boolean) => run(state, (s) => insertImages(s, ['one', 'two'], 'a', stay));
    expect(above(insert(stateOf(p('a', 'Text'))))).toBe('two');
    expect(above(insert(stateOf(p('a'))))).toBe('two');
    expect(insert(stateOf(p('a', 'Text'), p('b', 'Next'))).selection.$from.parent.textContent).toBe('Next');
    // Nothing but another picture below: typing there would replace it.
    const between = insert(stateOf(p('a', 'Text'), image('g', '', 'old')));
    expect(kinds(between)).toEqual(['Text', 'one', 'two', '', 'old']);
    expect(above(between)).toBe('two');

    // A topic below: the next words would become part of its title.
    expect(kinds(insert(stateOf(p('a', 'Text'), topic('t', 'Next'), p('b', 'After'))))).toEqual(['Text', 'one', 'two', '', 'Next', 'After']);

    const typing = cursor(stateOf(p('a', 'Text'), p('b', 'Next')), 9);
    const { $from } = insert(typing, true).selection;
    expect([$from.parent.textContent, $from.parentOffset]).toEqual(['Next', 2]);
  });

  it('can be selected by id, and their text changed', () => {
    const state = run(stateOf(p('a', 'Text'), image('g'), p('b')), (s) => caretInBlock(s, 'g'));
    expect(state.selection).toBeInstanceOf(NodeSelection);
    expect(topBlock(state.selection)?.attrs.id).toBe('g');
    const next = run(state, (s) => setImageText(s, s.selection.from, { caption: 'A map' }));
    expect(next.doc.child(1).attrs).toMatchObject({ caption: 'A map', alt: '' });
    expect(ids(next)).toEqual(['a', 'g', 'b']);
    expect(setImageText(state, 0, { caption: 'Not a picture' })).toBeNull();
  });
});
