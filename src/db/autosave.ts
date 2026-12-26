import type { Node } from '@tiptap/pm/model';
import { newId } from '../core/id';
import { docStats } from '../core/stats';
import type { DocJSON } from '../editor/schema';
import { draftPrefix, isStorageFull } from './db';
import { createVersion, getEssay, saveEssayDoc, updateVersion } from './repo';
import type { Essay } from './types';

export type SaveState = { status: 'saved' | 'saving' } | { status: 'error'; message: string; full: boolean; revision: number };

export interface AutosaveHost {
  onState(state: SaveState): void;
  /** Shows the stored text in the editor and returns the document now in it. */
  load(essay: Essay): Node;
  /** Another tab saved first; this tab's text was kept as a version and `load` was called. */
  onConflict(): void;
}

const DELAY = 600;
const RETRY = 5000;

/**
 * Saves one open essay. Lives outside React, so leaving the page cannot cut a save short.
 * Document nodes are immutable, so `doc !== savedDoc` means there are unsaved changes.
 */
export class Autosave {
  private revision: number;
  private doc: Node;
  private savedDoc: Node | null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<boolean> | null = null;
  private readonly draftKey: string;
  /** The last save did not succeed. */
  failing = false;
  /** localStorage has what could not be saved. */
  hasDraft = false;
  private left = false;

  constructor(
    private essay: Essay,
    doc: Node,
    private host: AutosaveHost,
    /** The key of the draft the document was recovered from, when it is not stored yet. */
    recovered: string | null = null,
  ) {
    this.revision = essay.revision;
    this.doc = doc;
    this.savedDoc = recovered ? null : doc;
    this.draftKey = ownDraft(`${draftPrefix(essay.id)}:${newId()}`, recovered);
  }

  get dirty(): boolean {
    return this.doc !== this.savedDoc;
  }

  changed(doc: Node): void {
    if (doc === this.doc) return;
    this.doc = doc;
    if (!this.dirty) return;
    if (!this.failing) this.host.onState({ status: 'saving' });
    this.schedule(DELAY);
  }

  /** Saves now. False when something is still unsaved because the save failed. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer);
    this.running ??= this.save().finally(() => (this.running = null));
    return this.running;
  }

  /** For tab hide: a synchronous copy first, since a closing tab may not finish an IndexedDB write. */
  flushOnHide(): void {
    if (!this.dirty) return;
    this.keepDraft();
    void this.flush();
  }

  /** The essay is no longer on screen. From here on its draft holds what cannot be saved, and the next visit goes on from there. */
  leave(): void {
    this.left = true;
    void this.flush();
  }

  private keepDraft(): void {
    this.hasDraft = writeDraft(this.draftKey, { revision: this.revision, doc: this.doc.toJSON() });
  }

  /** The stored essay changed. Follows it when this tab has nothing unsaved; otherwise the next save finds the conflict. */
  stored(essay: Essay): void {
    if (essay.revision <= this.revision || this.dirty || this.running) return;
    this.adopt(essay);
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private adopt(essay: Essay): void {
    this.revision = essay.revision;
    this.doc = this.savedDoc = this.host.load(essay);
  }

  private async save(): Promise<boolean> {
    try {
      while (this.dirty) {
        const doc = this.doc;
        const result = await saveEssayDoc(this.essay.id, doc.toJSON(), docStats(doc).words, this.revision);
        if (result.status === 'conflict') {
          const latest = (await getEssay(this.essay.id)) ?? result.latest;
          // Nothing may be awaited between the last kept copy and `adopt`, or typing in that gap is lost.
          await this.keepLosingCopy(result.versionId, doc);
          this.adopt(latest);
          this.host.onConflict();
        } else {
          this.revision = result.revision;
          this.savedDoc = doc;
        }
      }
    } catch (error) {
      this.failing = true;
      // Another tab may delete unused pictures to make room, and must find the ones in this text.
      this.keepDraft();
      // Nothing could open the copy of an essay that was deleted for good.
      const isGone = !(await getEssay(this.essay.id).catch(() => this.essay));
      if (isGone) this.hasDraft = false;
      this.host.onState({ status: 'error', message: error instanceof Error ? error.message : String(error), full: isStorageFull(error), revision: this.revision });
      if (!this.left || !(this.hasDraft || isGone)) this.schedule(RETRY);
      return false;
    }
    this.failing = false;
    localStorage.removeItem(this.draftKey);
    this.host.onState({ status: 'saved' });
    return true;
  }

  /** Typing goes on while the conflict is written, so repeat until the version holds the newest text. */
  private async keepLosingCopy(versionId: string, kept: Node): Promise<void> {
    while (this.doc !== kept) {
      kept = this.doc;
      await updateVersion(versionId, { doc: kept.toJSON() });
    }
  }
}

interface Draft {
  revision: number;
  doc: DocJSON;
}

/** False when there is no room for it. */
function writeDraft(key: string, draft: Draft): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Moves a recovered draft to a key of this tab: the tab that wrote it may still be open and write it again. */
function ownDraft(key: string, recovered: string | null): string {
  const text = recovered && localStorage.getItem(recovered);
  if (!text) return key;
  localStorage.removeItem(recovered);
  try {
    localStorage.setItem(key, text);
    return key;
  } catch {
    localStorage.setItem(recovered, text);
    return recovered;
  }
}

/**
 * Picks up text that closed tabs could not finish saving. Returns the draft that follows the stored
 * text; its key goes to the `Autosave` that will store it. Any other becomes a version.
 */
export async function recoverDraft(essay: Essay): Promise<{ key: string; doc: DocJSON } | null> {
  let recovered: { key: string; doc: DocJSON } | null = null;
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(draftPrefix(essay.id)))) {
    let draft: Draft | null = null;
    try {
      draft = JSON.parse(localStorage.getItem(key)!);
    } catch {
      // Cut off while it was written. There is nothing to read in it.
    }
    if (draft && JSON.stringify(draft.doc) !== JSON.stringify(essay.doc)) {
      if (!recovered && draft.revision === essay.revision) {
        recovered = { key, doc: draft.doc };
        continue;
      }
      try {
        await createVersion(essay.id, draft.doc, 'Recovered after a tab closed');
      } catch (error) {
        // Storage may be full. The draft waits for the next visit.
        console.error(error);
        continue;
      }
    }
    localStorage.removeItem(key);
  }
  return recovered;
}
