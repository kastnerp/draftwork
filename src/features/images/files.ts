import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { topBlock } from '../../core/blocks';
import { insertImages } from '../../core/images';
import { isStorageFull } from '../../db/db';
import { addImage } from '../../db/images';
import { toast } from '../../ui';

/** Longest side in pixels: sharp on a printed page, and a photo from a phone shrinks to a tenth. */
const LONGEST = 2000;
/** A PNG that takes more characters than this is most likely a photo, which JPEG stores far smaller. */
const HEAVY = 2_000_000;

/** Stores a picture, made smaller where that helps. Drawing it again also leaves out where a photo was taken. */
export async function storeImage(file: Blob, id?: string): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, LONGEST / Math.max(image.naturalWidth, image.naturalHeight));
    const [width, height] = [image.naturalWidth, image.naturalHeight].map((n) => Math.max(1, Math.round(n * scale)));
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, width, height);
    let src = file.type === 'image/jpeg' ? '' : canvas.toDataURL('image/png');
    if (!src || src.length > HEAVY) {
      // JPEG has no transparency, and would show it as black.
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = 'white';
      context.fillRect(0, 0, width, height);
      src = canvas.toDataURL('image/jpeg', 0.88);
    }
    return await addImage({ src, width, height }, id);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const running = new Set<Promise<void>>();

/** Waits for the pictures that are still being prepared. */
export async function picturesInserted(): Promise<void> {
  while (running.size) await Promise.allSettled(running);
}

/** Puts picture files into the text, below the block with this id or below the cursor. */
export function insertFiles(editor: Editor, files: File[], blockId?: string | null): Promise<void> {
  const insertion = insert(editor, files, blockId).finally(() => running.delete(insertion));
  running.add(insertion);
  return insertion;
}

async function insert(editor: Editor, files: File[], blockId?: string | null): Promise<void> {
  const before = editor.state;
  const focused = document.activeElement;
  const at = blockId ?? topBlock(before.selection)?.attrs.id ?? null;
  const ids: string[] = [];
  for (const file of files) {
    try {
      ids.push(await storeImage(file));
    } catch (error) {
      const why = isStorageFull(error)
        ? 'storage is full'
        : error instanceof DOMException && error.name === 'EncodingError'
          ? 'this browser cannot read it as a picture'
          : (error as Error).message;
      toast(`“${file.name}” was not inserted: ${why}.`, { tone: 'error' });
    }
  }
  if (editor.isDestroyed) return;
  const { state, view } = editor;
  // Preparing takes a moment, in which the writer may have gone on, here or in another field.
  const wentOn = state.doc !== before.doc || !state.selection.eq(before.selection) || document.activeElement !== focused;
  const tr = insertImages(state, ids, at, wentOn);
  if (!tr) return;
  view.dispatch(closeHistory(wentOn ? tr : tr.scrollIntoView()));
  if (!wentOn) view.focus();
}

/** Kept, because Safari forgets a file field that nothing holds on to before it has answered. */
let chooser: HTMLInputElement | null = null;

export function chooseImages(editor: Editor): void {
  chooser = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true });
  chooser.onchange = () => void insertFiles(editor, [...chooser!.files!]);
  chooser.click();
}
