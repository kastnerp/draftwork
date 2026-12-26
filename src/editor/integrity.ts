import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { repair } from '../core/integrity';

const BLOCKS = ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'blockquote', 'outlineTopic', 'image'];

/** Gives every block an `id` attribute and keeps ids and rewrite marks sound after each edit. */
export const Integrity = Extension.create({
  name: 'integrity',
  addGlobalAttributes: () => [
    {
      types: BLOCKS,
      attributes: {
        id: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-id'),
          renderHTML: ({ id }) => (id ? { 'data-id': id } : {}),
        },
      },
    },
  ],
  addProseMirrorPlugins: () => [new Plugin({ appendTransaction: repair })],
});
