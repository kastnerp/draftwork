import type { Node } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { findBlock, insideBlock, topBlock } from '../../core/blocks';
import { insertBlocks, insertSentences } from '../../core/moves';
import { separateRewrites } from '../../core/rewrites';
import type { Range } from '../../core/segment';
import { sentenceAt, sentenceBlocks } from '../../core/sentences';
import type { NoteLink } from '../../db/types';

/**
 * Where the passage a note points at is now: the quoted sentences, else the paragraph they were in.
 * A sentence that moved to another paragraph is found by its text. Null when it is gone.
 */
export function locate(doc: Node, { anchorId, quote }: NoteLink): Range | null {
  const blocks = sentenceBlocks(doc);
  const home = blocks.find((b) => b.id === anchorId);
  const quoted = home?.sentences.filter((s) => s.text && quote?.includes(s.text)) ?? [];
  if (quoted.length) return { from: quoted[0].from, to: quoted[quoted.length - 1].to };
  const moved = quote && blocks.flatMap((b) => b.sentences).find((s) => s.text === quote);
  if (moved) return { from: moved.from, to: moved.to };
  const block = anchorId ? findBlock(doc, anchorId) : null;
  return block && insideBlock(block);
}

/**
 * Puts a saved passage back at the cursor. Sentences cut out of a paragraph that is still in the
 * essay go behind the current sentence; whole blocks go below the current block.
 */
export function insertPassage(state: EditorState, body: Node, anchorId?: string): Transaction | null {
  const { doc, selection } = state;
  const { parent } = selection.$head;
  const blocks = [...separateRewrites(doc, body).children];
  const wasInline = blocks.length === 1 && blocks[0].type.name === 'paragraph' && !!anchorId && findBlock(doc, anchorId) !== null;
  if (wasInline && parent.type.name === 'paragraph') {
    const active = sentenceAt(doc, selection.head);
    return insertSentences(state, [blocks[0].content], { blockId: parent.attrs.id, index: active ? active.index + 1 : 0 });
  }
  const current = topBlock(selection);
  return insertBlocks(state, blocks, current && { blockId: current.attrs.id, side: 'after' });
}
