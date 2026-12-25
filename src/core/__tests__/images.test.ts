import { NodeSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { topBlock } from '../blocks';
import { insertImages, setImageText } from '../images';
import { caretInBlock } from '../outline';
import { ids, image, li, p, run, stateOf, ul } from './helpers';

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
