import type { Extensions } from '@tiptap/core';
import { Selection } from '@tiptap/extensions';
import { ImageFiles } from '../images/imageFiles';
import { ReadabilityHighlights } from '../readability/highlights';
import { Find } from './find';
import { SlashMenu } from './slashMenu';

/** Editor plugins for the essay itself; they add no nodes or marks. Selection keeps selected text visible while a panel has focus. */
export const produceExtensions: Extensions = [SlashMenu, ImageFiles, ReadabilityHighlights, Find, Selection];
