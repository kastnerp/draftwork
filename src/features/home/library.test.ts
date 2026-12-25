import { describe, expect, it } from 'vitest';
import type { Folder } from '../../db/types';
import { childFolders, docText, folderPath, folderRows, search } from './library';

const text = (value: string) => ({ type: 'text', text: value });

describe('docText', () => {
  it('joins pieces of one paragraph directly and separates blocks', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('Riv'), text('er'), { type: 'hardBreak' }, text('path')] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('Item')] }] }] },
        { type: 'paragraph' },
      ],
    };
    expect(docText(doc).trim()).toBe('River path Item');
  });
});

describe('search', () => {
  it('needs every word, in the name or in the text', () => {
    expect(search('River flood', 'On rivers', 'Why paths FLOOD.')).toEqual({
      excerpt: { before: 'Why paths ', match: 'FLOOD', after: '.' },
    });
    expect(search('river drought', 'On rivers', 'Why paths flood.')).toBeNull();
  });

  it('has no excerpt when only the name matches', () => {
    expect(search('rivers', 'On rivers', 'Text.')).toEqual({ excerpt: null });
  });

  it('marks a shortened excerpt', () => {
    const { before, match, after } = search('needle', '', `${'a '.repeat(50)}needle${' b'.repeat(80)}`)!.excerpt!;
    expect(before).toBe(`…${'a '.repeat(20)}`);
    expect(match).toBe('needle');
    expect(after).toBe(`${' b'.repeat(50)}…`);
  });
});

describe('folders', () => {
  const folder = (id: string, parentId: string | null): Folder => ({ id, parentId, name: id, color: 'slate', createdAt: 0 });
  const folders = [folder('b', null), folder('a', 'b'), folder('deep', 'a'), folder('orphan', 'gone')];

  it('lists the tree in order, with orphans at the top', () => {
    expect(folderRows(folders).map((r) => [r.folder.id, r.depth])).toEqual([['b', 0], ['a', 1], ['deep', 2], ['orphan', 0]]);
    expect(childFolders(folders, 'b').map((f) => f.id)).toEqual(['a']);
  });

  it('finds the path to a folder', () => {
    expect(folderPath(folders, 'deep').map((f) => f.id)).toEqual(['b', 'a', 'deep']);
    expect(folderPath(folders, null)).toEqual([]);
  });
});
