// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { afterEach, describe, expect, it } from 'vitest';
import { h, ids, li, p, quote, stateOf, topic, ul } from '../../core/__tests__/helpers';
import { draftExtensions } from '../../editor/extensions';
import { activeBlockType, BLOCK_TYPES, matchBlockTypes } from './blocks';

let editor: Editor;
afterEach(() => editor?.destroy());

function open(...content: Node[]) {
  editor = new Editor({ element: document.createElement('div'), extensions: draftExtensions(), content: stateOf(...content).doc.toJSON() });
}
function change(label: string, blockId: string) {
  editor.state.doc.descendants((node, pos) => {
    if (node.attrs.id === blockId) editor.commands.setTextSelection(pos + 1);
  });
  BLOCK_TYPES.find((t) => t.label === label)!.set(editor.chain()).run();
}
const outline = (node: Node = editor.state.doc): string => {
  const parts: string[] = [];
  node.forEach((child) => parts.push(child.isTextblock ? `${child.type.name}:${child.attrs.id}` : `${child.type.name}(${outline(child)})`));
  return parts.join(' ');
};

describe('block types', () => {
  it.each(BLOCK_TYPES.map((t) => t.label))('%s keeps the id notes link to, from any other type', (label) => {
    for (const start of [p('x', 'Text'), h('x', 'Text'), topic('x', 'Text'), ul('u', li('i', p('x', 'Text'))), quote('q', p('x', 'Text'))]) {
      open(p('a', 'Before.'), start);
      change(label, 'x');
      expect(ids(editor.state)).toContain('x');
      expect(editor.state.doc.textContent).toBe('Before.Text');
      editor.state.doc.check();
      editor.destroy();
    }
  });

  it('changes and names the type', () => {
    open(p('a', 'A'), p('b', 'B'), p('c', 'C'));
    change('Heading 2', 'a');
    expect(activeBlockType(editor)!.label).toBe('Heading 2');
    change('Bulleted list', 'b');
    expect(activeBlockType(editor)!.label).toBe('Bulleted list');
    change('Outline topic', 'c');
    expect(outline()).toBe('heading:a bulletList(listItem(paragraph:b)) outlineTopic:c');
    change('Text', 'b');
    expect(outline()).toBe('heading:a paragraph:b outlineTopic:c');
  });

  it('takes one item out of the middle of a list, and a whole nested item out of both lists', () => {
    open(ul('u', li('1', p('a', 'A')), li('2', p('b', 'B')), li('3', p('c', 'C'), ul('v', li('4', p('d', 'D'))))));
    change('Text', 'b');
    expect(outline()).toBe('bulletList(listItem(paragraph:a)) paragraph:b bulletList(listItem(paragraph:c bulletList(listItem(paragraph:d))))');
    change('Heading 1', 'd');
    expect(outline()).toContain('heading:d');
  });
});

it('finds block types by name, other words and without the space', () => {
  const labels = (query: string) => matchBlockTypes(query).map((t) => t.label);
  expect(labels('')).toEqual([...BLOCK_TYPES.map((t) => t.label), 'Picture']);
  expect(labels('photo')).toEqual(['Picture']);
  expect(labels('h2')).toEqual(['Heading 2']);
  expect(labels('heading3')).toEqual(['Heading 3']);
  expect(labels('list')).toEqual(['Bulleted list', 'Numbered list']);
  expect(labels('zzz')).toEqual([]);
});
