import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { insertFiles } from './files';

const pictures = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'));

/** Takes pictures that are pasted or dropped into the essay. */
export const ImageFiles = Extension.create({
  name: 'imageFiles',
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        props: {
          handlePaste(_view, event) {
            const files = pictures(event.clipboardData);
            // Word and Excel add a picture of the text they copy.
            if (!files.length || event.clipboardData!.types.includes('text/plain')) return false;
            void insertFiles(editor, files);
            return true;
          },
          handleDrop(view, event) {
            const files = pictures(event.dataTransfer);
            if (!files.length) return false;
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
            const $pos = pos === undefined ? null : view.state.doc.resolve(pos);
            void insertFiles(editor, files, ($pos?.depth ? $pos.node(1) : ($pos?.nodeAfter ?? $pos?.nodeBefore))?.attrs.id);
            return true;
          },
        },
      }),
    ];
  },
});
