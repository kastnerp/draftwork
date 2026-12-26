import { Fragment, type Node } from '@tiptap/pm/model';
import { findBlock, joinFragments } from '../core/blocks';
import { removeBlocks, removeSentences } from '../core/moves';
import { plainText } from '../core/outline';
import { setReview } from '../core/rewrites';
import { refreshSentence, type Sentence } from '../core/sentences';
import { createNote } from '../db/repo';
import { toast } from '../ui';
import { shorten } from '../ui/format';
import type { Workspace } from './context';

/** What an action works on: some sentences, or whole top-level blocks (a section is all of its block ids). */
export type Passage = { sentences: Sentence[] } | { blockIds: string[] };

function read(doc: Node, passage: Passage): { content: Node[]; quote: string; anchorId: string } | null {
  let content: Node[];
  let anchorId: string;
  if ('blockIds' in passage) {
    content = passage.blockIds.flatMap((id) => findBlock(doc, id)?.node ?? []);
    anchorId = passage.blockIds[0];
  } else {
    const sentences = passage.sentences.flatMap((s) => refreshSentence(doc, s) ?? []).sort((a, b) => a.from - b.from);
    if (sentences.length !== passage.sentences.length) return null;
    const { schema } = doc.type;
    const space = Fragment.from(schema.text(' '));
    content = [...new Set(sentences.map((s) => s.blockId))].map((id) => {
      const parts = sentences.filter((s) => s.blockId === id).flatMap((s, i) => (i ? [space, s.content] : [s.content]));
      return schema.nodes.paragraph.create({ id }, joinFragments(parts));
    });
    anchorId = sentences[0]?.blockId;
  }
  return content.length ? { content, anchorId, quote: content.map(plainText).join(' ').trim() } : null;
}

const gone = () => toast('That text changed in the meantime. Please select it again.');

let saving = false;

/** Moves a passage out of the essay into a saved note, with its variants. The note is stored before the text goes. */
export async function saveForLater(ws: Workspace, passage: Passage): Promise<void> {
  // The text is still there while the note is stored, so a second request would save it twice.
  if (saving) return;
  saving = true;
  await move(ws, passage).finally(() => (saving = false));
}

async function move(ws: Workspace, passage: Passage): Promise<void> {
  const found = read(ws.editor.state.doc, passage);
  if (!found) return gone();
  const noteId = await createNote({
    kind: 'saved',
    title: shorten(found.quote),
    body: { type: 'doc', content: found.content.map((n) => n.toJSON()) },
    links: [{ essayId: ws.essay.id, anchorId: found.anchorId, quote: found.quote }],
  });
  const now = read(ws.editor.state.doc, passage);
  const same = now?.content.length === found.content.length && now.content.every((n, i) => n.eq(found.content[i]));
  if (!same || !ws.apply((s) => ('blockIds' in passage ? removeBlocks(s, passage.blockIds) : removeSentences(s, passage.sentences)))) {
    toast('Saved a copy. The text changed in the meantime, so it also stays in the essay.');
    return;
  }
  toast('Saved for later.', { action: { label: 'Show', onSelect: () => ws.openRight('notes', noteId) } });
}

/** Creates an empty note linked to a passage and opens it. */
export async function addNote(ws: Workspace, passage: Passage): Promise<void> {
  const found = read(ws.editor.state.doc, passage);
  if (!found) return gone();
  const noteId = await createNote({ links: [{ essayId: ws.essay.id, anchorId: found.anchorId, quote: found.quote }] });
  ws.openRight('notes', noteId);
}

/** Marks sentences for review, or clears the mark when all of them have it. */
export function toggleReview(ws: Workspace, sentences: Sentence[]): void {
  ws.apply((s) => setReview(s, sentences, !sentences.every((x) => x.review)));
}

