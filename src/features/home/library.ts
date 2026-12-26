import { BETWEEN } from '../../core/outline';
import type { Folder } from '../../db/types';
import type { DocJSON } from '../../editor/schema';

/** Reads the text straight from stored JSON, so a search stays quick and one damaged essay cannot stop it. */
export function docText(node: DocJSON): string {
  if (node.type === 'hardBreak') return ' ';
  if (!node.content) return node.text ?? '';
  const parts = node.content.map(docText);
  if (node.content.some((c) => c.type === 'text')) return parts.join('');
  return parts.filter(Boolean).join(node.type === 'doc' ? ' ' : BETWEEN);
}

export interface Excerpt {
  before: string;
  match: string;
  after: string;
}

/**
 * Null unless every word of the query is in the name or the text. The excerpt shows the first of
 * them that the text has.
 */
export function search(query: string, name: string, text: string): { excerpt: Excerpt | null } | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inName = name.toLowerCase();
  const inText = text.toLowerCase();
  if (!words.every((w) => inName.includes(w) || inText.includes(w))) return null;
  const word = words.find((w) => inText.includes(w));
  if (!word) return { excerpt: null };
  const at = inText.indexOf(word);
  const end = at + word.length;
  return {
    excerpt: {
      before: (at > 40 ? '…' : '') + text.slice(Math.max(0, at - 40), at),
      match: text.slice(at, end),
      after: text.slice(end, end + 100) + (text.length > end + 100 ? '…' : ''),
    },
  };
}

/** Folders directly inside one, or at the top for null. A folder whose parent is gone counts as top level. */
export function childFolders(folders: Folder[], parentId: string | null): Folder[] {
  const ids = new Set(folders.map((f) => f.id));
  return folders.filter((f) => (f.parentId && ids.has(f.parentId) ? f.parentId : null) === parentId);
}

/** Every folder in tree order. */
export function folderRows(folders: Folder[], parentId: string | null = null, depth = 0): { folder: Folder; depth: number }[] {
  return childFolders(folders, parentId).flatMap((folder) => [{ folder, depth }, ...folderRows(folders, folder.id, depth + 1)]);
}

/** The folder and those around it, outermost first. */
export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const folder = folders.find((f) => f.id === id);
  return folder ? [...folderPath(folders, folder.parentId), folder] : [];
}
