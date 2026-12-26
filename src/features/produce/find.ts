import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { blockText, coreTr } from '../../core/blocks';
import type { Range } from '../../core/segment';

interface FindState {
  query: string;
  matchCase: boolean;
  matches: Range[];
  /** Index of the match that Replace works on. */
  current: number;
  marks: DecorationSet;
}

/** `near` moves to the first match at or after a position. */
type FindMeta = Partial<Pick<FindState, 'query' | 'matchCase' | 'current'>> & { near?: number };

const key = new PluginKey<FindState>('find');

export const findState = (state: EditorState): FindState => key.getState(state)!;

export function findMatches(doc: Node, query: string, matchCase: boolean): Range[] {
  if (!query) return [];
  // A pattern, not toLowerCase(), because lower case can be longer than the original ("İ") and shift every position.
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'gu' : 'giu');
  const matches: Range[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    for (const { index, 0: text } of blockText(node).matchAll(pattern)) {
      matches.push({ from: pos + 1 + index, to: pos + 1 + index + text.length });
    }
    return false;
  });
  return matches;
}

/** Replaces matches in one step for undo. New text takes the formatting, variants and comments of the text it replaces. */
export function replaceRanges(state: EditorState, ranges: Range[], text: string): Transaction {
  const tr = coreTr(state);
  for (const { from, to } of ranges.toReversed()) {
    if (text) tr.replaceWith(from, to, state.schema.text(text, state.doc.nodeAt(from)!.marks));
    else tr.delete(from, to);
  }
  return tr;
}

export function replaceMatch(state: EditorState, text: string): Transaction | null {
  const { matches, current } = findState(state);
  const match = matches[current];
  if (!match) return null;
  const tr = replaceRanges(state, [match], text);
  // Past the new text, which may contain the query again.
  return tr.setMeta(key, { near: tr.mapping.map(match.to) } satisfies FindMeta);
}

export function replaceAll(state: EditorState, text: string): Transaction | null {
  const { matches } = findState(state);
  return matches.length ? replaceRanges(state, matches, text) : null;
}

export const setFind = (state: EditorState, meta: FindMeta): Transaction => state.tr.setMeta(key, meta).setMeta('addToHistory', false);

/** Goes to another match and scrolls to it. */
export function stepFind(view: EditorView, by: number): void {
  const { matches, current } = findState(view.state);
  if (matches.length) view.dispatch(setFind(view.state, { current: (current + by + matches.length) % matches.length }));
  showMatch(view);
}

export function showMatch(view: EditorView): void {
  view.dom.querySelector('.find-current')?.scrollIntoView({ block: 'center' });
}

function decorate(doc: Node, matches: Range[], current: number): DecorationSet {
  return DecorationSet.create(
    doc,
    matches.map(({ from, to }, i) => Decoration.inline(from, to, { class: i === current ? 'find-match find-current' : 'find-match' })),
  );
}

export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins: () => [
    new Plugin<FindState>({
      key,
      state: {
        init: () => ({ query: '', matchCase: false, matches: [], current: 0, marks: DecorationSet.empty }),
        apply(tr, old) {
          const meta = tr.getMeta(key) as FindMeta | undefined;
          if (!meta && (!tr.docChanged || !old.query)) return old;
          const { query, matchCase } = { ...old, ...meta };
          const searched = tr.docChanged || query !== old.query || matchCase !== old.matchCase;
          const matches = searched ? findMatches(tr.doc, query, matchCase) : old.matches;
          let current = meta?.current ?? old.current;
          if (searched) {
            const at = old.matches[old.current];
            const near = meta?.near ?? (at ? tr.mapping.map(at.from) : tr.selection.from);
            current = Math.max(0, matches.findIndex((m) => m.from >= near));
          }
          return { query, matchCase, matches, current, marks: decorate(tr.doc, matches, current) };
        },
      },
      props: { decorations: (state) => findState(state).marks },
    }),
  ],
});
