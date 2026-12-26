import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { readability, type IssueKind } from '../../core/readability';

export interface ReadabilityOptions {
  /** Whether anything is highlighted in the text. */
  on: boolean;
  /** Kinds the writer does not want to see. */
  hidden: IssueKind[];
  /** Highest school grade the writer aims for. */
  target: number;
}

const STORE = 'draftwork:readability';
const DEFAULTS: ReadabilityOptions = { on: false, hidden: [], target: 9 };

/** Kept for this browser and not in the essay: it is about how the writer works, not about the text. */
function stored(): ReadabilityOptions {
  try {
    const { on, hidden, target } = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return { on: on === true, hidden: Array.isArray(hidden) ? hidden : [], target: Number.isFinite(target) ? target : DEFAULTS.target };
  } catch {
    return DEFAULTS;
  }
}

interface HighlightState {
  options: ReadabilityOptions;
  marks: DecorationSet;
}

const key = new PluginKey<HighlightState>('readability');

export const readabilityOptions = (state: EditorState): ReadabilityOptions => key.getState(state)!.options;

export function setReadability(view: EditorView, patch: Partial<ReadabilityOptions>): void {
  const options = { ...readabilityOptions(view.state), ...patch };
  view.dispatch(view.state.tr.setMeta(key, options).setMeta('addToHistory', false));
  // Last, because it throws when the storage is full.
  localStorage.setItem(STORE, JSON.stringify(options));
}

function highlight(doc: Node, options: ReadabilityOptions): HighlightState {
  if (!options.on) return { options, marks: DecorationSet.empty };
  const issues = readability(doc, options.target).issues.filter((i) => !options.hidden.includes(i.kind));
  return { options, marks: DecorationSet.create(doc, issues.map(({ from, to, kind }) => Decoration.inline(from, to, { class: `issue issue-${kind}` }))) };
}

export const ReadabilityHighlights = Extension.create({
  name: 'readabilityHighlights',
  addProseMirrorPlugins: () => [
    new Plugin<HighlightState>({
      key,
      state: {
        init: (_, { doc }) => highlight(doc, stored()),
        apply(tr, old) {
          const options = (tr.getMeta(key) as ReadabilityOptions | undefined) ?? old.options;
          return options === old.options && !tr.docChanged ? old : highlight(tr.doc, options);
        },
      },
      props: { decorations: (state) => key.getState(state)!.marks },
    }),
  ],
});
