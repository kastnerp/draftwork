import type { Node } from '@tiptap/pm/model';
import { isHistoryTransaction } from '@tiptap/pm/history';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import type { StepMap } from '@tiptap/pm/transform';
import { ATOM, blockText, CORE_OP } from './blocks';
import { newId } from './id';
import { splitSentences, trimRange, type Range } from './segment';
import { lineage, rewriteRuns, type RewriteAttrs, type RewriteRun } from './sentences';

/**
 * Keeps two promises after every edit:
 * - every block has its own id;
 * - every rewrite id is one unbroken, trimmed stretch of one block, and typing never drops variants
 *   or pulls a neighbouring sentence into them.
 * Returns the correction, or null. It is grouped with the edit in the undo history.
 */
export function repair(trs: readonly Transaction[], before: EditorState, after: EditorState): Transaction | null {
  if (!trs.some((t) => t.docChanged)) return null;
  const tr = after.tr;
  const maps = trs.flatMap((t) => t.mapping.maps);
  const inserted = insertedRanges(maps);
  // Core operations and undo produce finished documents. Only typing, pasting and the like need interpreting.
  const typed = !trs.some((t) => t.getMeta(CORE_OP) || isHistoryTransaction(t));

  repairBlockIds(tr, before.doc, maps);
  repairRewrites(tr, inserted, typed);
  if (typed) keepReplacedRewrite(tr, before.doc, maps);
  return tr.docChanged || tr.storedMarksSet ? tr : null;
}

const mapThrough = (maps: readonly StepMap[], pos: number, assoc: number) => maps.reduce((p, map) => map.map(p, assoc), pos);

/** Ranges of the current document that the edit brought in. */
function insertedRanges(maps: readonly StepMap[]): Range[] {
  const ranges: Range[] = [];
  maps.forEach((map, i) => {
    const rest = maps.slice(i + 1);
    map.forEach((_from, _to, newFrom, newTo) => {
      const from = mapThrough(rest, newFrom, 1);
      const to = mapThrough(rest, newTo, -1);
      if (to > from) ranges.push({ from, to });
    });
  });
  return ranges;
}

function repairBlockIds(tr: Transaction, oldDoc: Node, maps: readonly StepMap[]): void {
  const byId = new Map<string | null, { node: Node; pos: number }[]>();
  tr.doc.descendants((node, pos) => {
    if (node.isInline) return false;
    if ('id' in node.attrs) byId.set(node.attrs.id, [...(byId.get(node.attrs.id) ?? []), { node, pos }]);
    return true;
  });

  const shared = new Map([...byId].filter(([id, found]) => id !== null && found.length > 1));
  const home = new Map<string, number>();
  if (shared.size) {
    oldDoc.descendants((node, pos) => {
      if (shared.has(node.attrs.id)) home.set(node.attrs.id, mapThrough(maps, pos, 1));
      return !node.isTextblock;
    });
  }

  for (const [id, found] of byId) {
    let keeper = found.find((f) => f.pos === home.get(id!)) ?? found[0];
    // Splitting at the very start leaves the original empty; the id belongs with the text.
    if (!keeper.node.content.size) keeper = found.find((f) => f.node.content.size) ?? keeper;
    for (const block of found) if (id === null || block !== keeper) tr.setNodeAttribute(block.pos, 'id', newId());
  }
}

interface Run extends RewriteRun {
  /** Position of the block's content; run offsets count from here. */
  start: number;
}

function repairRewrites(tr: Transaction, inserted: Range[], typed: boolean): void {
  const type = tr.doc.type.schema.marks.rewrite;
  if (!type) return;
  const isNew = (from: number, to: number) => inserted.some((r) => r.from <= from && r.to >= to);
  const all: Run[] = [];

  tr.doc.descendants((block, pos) => {
    if (!block.isTextblock) return true;
    const found = rewriteRuns(block);
    if (!found.length) return false;
    const start = pos + 1;
    const text = blockText(block);
    const mark = (from: number, to: number, run: RewriteRun) => tr.addMark(start + from, start + to, run.mark);
    const unmark = (from: number, to: number) => from < to && tr.removeMark(start + from, start + to, type);

    const joined = found.reduce<RewriteRun[]>((kept, run) => {
      const last = kept[kept.length - 1];
      if (last && belongTogether(last, run)) {
        mark(last.to, run.to, last);
        last.to = run.to;
      } else kept.push(run);
      return kept;
    }, []);

    const runs = joined.filter((run) => {
      const { from, to } = trimRange(text, run.from, run.to);
      unmark(run.from, from);
      unmark(to, run.to);
      Object.assign(run, { from, to });
      return from < to;
    });

    if (typed && inserted.some((r) => r.from < start + text.length && r.to > start)) {
      runs.forEach((run, i) => {
        const room = { from: runs[i - 1]?.to ?? 0, to: runs[i + 1]?.from ?? text.length };
        const grown = followTyping(text, run, room, (at) => isNew(start + at, start + at + 1));
        if (grown.from < run.from || grown.to > run.to) mark(grown.from, grown.to, run);
        unmark(run.from, grown.from);
        unmark(grown.to, run.to);
        Object.assign(run, grown);
      });
    }
    all.push(...runs.map((run) => ({ ...run, start })));
    return false;

    function belongTogether(a: RewriteRun, b: RewriteRun): boolean {
      const gap = text.slice(a.to, b.from);
      const [x, y] = [a.mark.attrs as RewriteAttrs, b.mark.attrs as RewriteAttrs];
      if (lineage(x.id) !== lineage(y.id)) return false;
      const pasted = (r: RewriteRun) => isNew(start + r.from, start + r.to);
      if (typed && x.id === y.id && isNew(start + a.to, start + b.from) && !pasted(a) && !pasted(b)) return true;
      return !gap.trim() && !(typed && (pasted(a) || pasted(b))) && a.mark.eq(type.create({ ...y, id: x.id }));
    }
  });

  const byId = new Map<string, Run[]>();
  for (const run of all) byId.set(run.mark.attrs.id, [...(byId.get(run.mark.attrs.id) ?? []), run]);
  for (const [id, runs] of byId) {
    if (runs.length < 2) continue;
    const copied = (r: Run) => isNew(r.start + r.from, r.start + r.to);
    const keeper = runs.find((r) => !copied(r)) ?? runs[0];
    for (const run of runs) {
      if (run === keeper) continue;
      const fresh = copied(run) ? newId() : `${lineage(id)}~${newId().slice(0, 8)}`;
      tr.addMark(run.start + run.from, run.start + run.to, type.create({ ...run.mark.attrs, id: fresh }));
    }
  }
}

/**
 * Where a rewritten passage begins and ends after typing next to it. It takes in new text that
 * continues its sentence, never text that was already beside it, and lets go of a whole new sentence
 * typed directly in front of or behind it.
 */
function followTyping(text: string, run: RewriteRun, room: Range, isNew: (at: number) => boolean): Range {
  const sentences = splitSentences(text);
  const holding = (at: number) => sentences.find((s) => s.from <= at && at < s.to);
  let { from, to } = run;

  const end = Math.min(holding(to - 1)?.to ?? to, room.to);
  for (let i = to; i < end && (isNew(i) || /\s/.test(text[i])); i++) if (!/\s/.test(text[i])) to = i + 1;

  // In front, only text that touches the passage: "New. |Old." is a new sentence, not an edit of the old one.
  const begin = Math.max(holding(from)?.from ?? from, room.from);
  while (from > begin && isNew(from - 1) && !/\s/.test(text[from - 1])) from--;

  const { variants, selected } = run.mark.attrs as RewriteAttrs;
  const base = plain(variants[selected]);
  const inner = splitSentences(text.slice(from, to));
  const holdsBase = (first: number, last: number) =>
    base !== '' && text.slice(from + inner[first].from, from + inner[last].to).includes(base);
  let [first, last] = [0, inner.length - 1];
  while (first < last && holdsBase(first + 1, last)) first++;
  while (first < last && holdsBase(first, last - 1)) last--;
  return inner.length ? { from: from + inner[first].from, to: from + inner[last].to } : { from, to };
}

function plain(json: RewriteAttrs['variants'][number] | undefined): string {
  return (json ?? []).map((n) => (n.type === 'text' ? String(n.text) : n.type === 'hardBreak' ? '\n' : ATOM)).join('').trim();
}

/** Typing over a whole rewritten passage, or deleting it to type it again, is an edit of its chosen variant. */
function keepReplacedRewrite(tr: Transaction, oldDoc: Node, maps: readonly StepMap[]): void {
  const type = tr.doc.type.schema.marks.rewrite;
  if (!type || !maps.length) return;
  maps[0].forEach((oldFrom, oldTo, newFrom, newTo) => {
    const $from = oldDoc.resolve(oldFrom);
    if (oldTo === oldFrom || !$from.parent.isTextblock || oldTo > $from.end()) return;
    const offset = $from.start();
    const text = blockText($from.parent);
    const deleted = trimRange(text, oldFrom - offset, oldTo - offset);
    const run = rewriteRuns($from.parent).find((r) => r.from === deleted.from && r.to === deleted.to);
    if (!run || holdsRewrite(tr.doc, run.mark.attrs.id)) return;

    const rest = maps.slice(1);
    const from = mapThrough(rest, newFrom, -1);
    const to = mapThrough(rest, newTo, 1);
    const $at = tr.doc.resolve(from);
    if (!$at.parent.isTextblock || !$at.parent.type.allowsMarkType(type) || to > $at.end()) return;
    const typed = trimRange(blockText($at.parent), from - $at.start(), to - $at.start());
    if (typed.from < typed.to) {
      if (!tr.doc.rangeHasMark(from, to, type)) tr.addMark($at.start() + typed.from, $at.start() + typed.to, run.mark);
    } else if (tr.selection.empty && tr.selection.from >= from && tr.selection.from <= to) {
      tr.setStoredMarks(run.mark.addToSet(tr.storedMarks ?? tr.selection.$from.marks()));
    }
  });
}

function holdsRewrite(doc: Node, id: string): boolean {
  let found = false;
  doc.descendants((node) => {
    if (node.isTextblock) found ||= rewriteRuns(node).some((r) => r.mark.attrs.id === id);
    return !found && !node.isTextblock;
  });
  return found;
}
