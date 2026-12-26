import type { Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

/** Turns the document into `next` by replacing only what differs, so the cursor and the undo history hold for the rest. */
export function replaceDifference(tr: Transaction, next: Node): Transaction {
  const { doc } = tr;
  const from = doc.content.findDiffStart(next.content);
  if (from === null) return tr;
  const { a, b } = doc.content.findDiffEnd(next.content)!;
  // Repeated text can match from both sides, as when "aa" becomes "aaa".
  const overlap = Math.max(0, from - Math.min(a, b));
  tr.replace(from, a + overlap, next.slice(from, b + overlap));
  return tr.doc.eq(next) ? tr : tr.replaceWith(0, tr.doc.content.size, next.content);
}
