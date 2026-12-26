import type { Editor } from '@tiptap/react';

/**
 * Call after something that may have taken away the focused element: a tool that closed, or a row
 * whose text went. The keyboard goes on at the active row of the open tool, or else in the text.
 */
export function keepFocus(editor: Editor): void {
  if (document.activeElement !== document.body) return;
  const row = document.querySelector<HTMLElement>(
    '.tool-panel :is([data-active] .reorder-handle, [data-open] :checked, [data-open] .rewrite-row)',
  );
  if (row) row.focus();
  else editor.view.focus();
}

/** Call before removing the list item that has the focus: the next one takes it, or the panel after the last. */
export function leaveListItem(): void {
  const item = document.activeElement?.closest('li');
  const next = item?.nextElementSibling ?? item?.previousElementSibling;
  (next?.querySelector<HTMLElement>('button') ?? item?.closest<HTMLElement>('.right-panel'))?.focus();
}
