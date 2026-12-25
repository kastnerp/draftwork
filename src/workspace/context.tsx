import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import type { Node } from '@tiptap/pm/model';
import { createContext, useContext } from 'react';
import type { Op } from '../core/blocks';
import type { Range } from '../core/segment';
import { sentenceAt, type Sentence } from '../core/sentences';
import type { SaveState } from '../db/autosave';
import type { CitationStyle, Essay } from '../db/types';
import type { DocJSON } from '../editor/schema';

/** The corkboard is the outline, spread out in the place of the text. */
export type LeftTool = 'outline' | 'board' | 'produce' | 'rewrite' | 'reorder';
export type RightTool = 'info' | 'readability' | 'notes' | 'comments' | 'references' | 'versions' | 'export' | 'settings';

export interface Workspace {
  /** Live record from the database. Its `doc` lags behind; the current text is `editor.state.doc`. */
  essay: Essay;
  editor: Editor;

  left: LeftTool;
  setLeft(tool: LeftTool): void;
  right: RightTool | null;
  /** Opens a right panel, or closes it with null. `itemId` asks the panel to show that note, comment or reference. */
  openRight(tool: RightTool | null, itemId?: string): void;
  /** The item last asked for through `openRight`. */
  rightItemId: string | null;

  /**
   * Runs a core operation as one undo step. False when it was not possible or changed nothing.
   * A text field that calls this on every key passes a name of its own as `field`, so that what is
   * typed without a pause is one step, as in the essay.
   */
  apply(op: Op, field?: string): boolean;
  /** Makes a sentence active: puts the cursor in it and scrolls to it. Focus stays where it is. */
  activate(sentence: Sentence): void;
  scrollToBlock(blockId: string): void;
  /** Scrolls to a range and flashes it. */
  reveal(range: Range): void;
  /** Only the text is on screen. Opening a tool ends it. */
  full: { on: boolean; set(on: boolean): void; centred: boolean; setCentred(centred: boolean): void };
  /** Leaves the corkboard, which stands where the text is. */
  showText(): void;
  /** Dims the document around a range; null ends it. Clear it when your panel closes. */
  spotlight(range: Range | null): void;

  /** Stores the current text as a Version. Await it before anything destructive. */
  snapshot(reason: string, name?: string): Promise<void>;
  /** Replaces the whole text as one undo step. Call `snapshot` first. Throws when the document is damaged. */
  replaceDoc(doc: DocJSON): void;
  /** Saves now. False when the save failed; the failure is already on screen. */
  flush(): Promise<boolean>;
  saveState: SaveState;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('useWorkspace needs an open essay');
  return workspace;
}

/** Style for in-text citations; also set outside an essay, where it is APA. */
export const useCitationStyle = (): CitationStyle => useContext(WorkspaceContext)?.essay.citationStyle ?? 'apa';

/** The current document. Re-renders on every text change, not on cursor moves. */
export function useDoc(): Node {
  const { editor } = useWorkspace();
  return useEditorState({ editor, selector: (s) => s.editor.state.doc, equalityFn: Object.is });
}

/** The sentence the cursor is in. This is the one shared notion of "active" for every tool. */
export function useActiveSentence(): Sentence | null {
  const { editor } = useWorkspace();
  return useEditorState({
    editor,
    selector: (s) => sentenceAt(s.editor.state.doc, s.editor.state.selection.head),
    equalityFn: (a, b) => a?.key === b?.key && a?.from === b?.from && !!a?.content.eq(b!.content),
  });
}
