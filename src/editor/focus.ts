import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Range } from '../core/segment';

interface FocusState {
  /** Everything outside this range is dimmed. */
  spotlight: Range | null;
  /** Briefly highlighted after jumping to it. */
  flash: Range | null;
}

const key = new PluginKey<FocusState>('focus');

export const FocusRanges = Extension.create({
  name: 'focusRanges',
  addProseMirrorPlugins: () => [
    new Plugin<FocusState>({
      key,
      state: {
        init: () => ({ spotlight: null, flash: null }),
        apply(tr, value) {
          const move = (r: Range | null) => {
            if (!r || !tr.docChanged) return r;
            const [from, to] = [tr.mapping.mapResult(r.from, -1), tr.mapping.mapResult(r.to, 1)];
            const removed = from.deletedAcross && to.deletedAcross;
            return !removed && to.pos > from.pos ? { from: from.pos, to: to.pos } : null;
          };
          return { spotlight: move(value.spotlight), flash: move(value.flash), ...tr.getMeta(key) };
        },
      },
      props: {
        attributes: (state): Record<string, string> => (key.getState(state)?.spotlight ? { class: 'is-dimmed' } : {}),
        decorations(state: EditorState) {
          const { spotlight, flash } = key.getState(state)!;
          const marks = [];
          if (spotlight) marks.push(Decoration.inline(spotlight.from, spotlight.to, { class: 'in-spotlight' }));
          if (flash) marks.push(Decoration.inline(flash.from, flash.to, { class: 'is-flashing' }));
          return DecorationSet.create(state.doc, marks);
        },
      },
    }),
  ],
});

/** Dims everything except a range; null ends it. */
export function setSpotlight(view: EditorView, range: Range | null): void {
  const now = key.getState(view.state)?.spotlight ?? null;
  if (now?.from === range?.from && now?.to === range?.to) return;
  view.dispatch(view.state.tr.setMeta(key, { spotlight: range }));
}

const timers = new WeakMap<EditorView, number>();

export function flashRange(view: EditorView, range: Range): void {
  clearTimeout(timers.get(view));
  view.dispatch(view.state.tr.setMeta(key, { flash: range }));
  timers.set(
    view,
    window.setTimeout(() => {
      if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(key, { flash: null }));
    }, 1600),
  );
}
