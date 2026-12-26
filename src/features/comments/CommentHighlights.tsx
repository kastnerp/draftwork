import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { listComments } from '../../db/repo';
import { useWorkspace } from '../../workspace/context';

const COLORS = { comment: 'ochre', needs_work: 'red', good_work: 'green' } as const;

/**
 * Styles comment marks by their record and opens the comment when its text is clicked. A mark without
 * an open record (resolved, deleted, or pasted from another essay) stays plain.
 */
export function CommentHighlights() {
  const { editor, essay, left, right, rightItemId, openRight, full } = useWorkspace();
  const comments = useLiveQuery(() => listComments(essay.id), [essay.id]);
  const open = comments?.filter((c) => c.resolvedAt === null);

  useEffect(() => {
    const { dom } = editor.view;
    function onClick(event: MouseEvent) {
      // In full screen and in Produce nothing opens beside the text unless the writer asked for it.
      if (!editor.state.selection.empty || full.on || (left === 'produce' && right !== 'comments')) return;
      let el = (event.target as Element).closest<HTMLElement>('[data-comment]');
      while (el && !open?.some((c) => c.id === el!.dataset.comment)) el = el.parentElement!.closest<HTMLElement>('[data-comment]');
      if (el) openRight('comments', el.dataset.comment);
    }
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  });

  const css = open?.map(({ id, kind }) => {
    const current = right === 'comments' && id === rightItemId ? 'outline: 2px solid var(--rule-strong);' : '';
    return `.document [data-comment="${CSS.escape(id)}"] { background: var(--${COLORS[kind]}-wash); ${current} }`;
  });
  return <style>{css?.join('\n')}</style>;
}
