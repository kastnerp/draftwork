import { useEditorState } from '@tiptap/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { newId } from '../../core/id';
import { addCommentMark, commentRanges, removeCommentMark } from '../../core/rewrites';
import { createComment, deleteComment, listComments, updateComment } from '../../db/repo';
import { COMMENT_CATEGORIES, type EssayComment } from '../../db/types';
import { Button, confirm, Icon, IconButton, Panel, toast, type IconName } from '../../ui';
import { useDoc, useWorkspace } from '../../workspace/context';
import { leaveListItem } from '../../workspace/focus';
import './comments.css';

type Kind = EssayComment['kind'];
type Category = EssayComment['category'];

const KINDS: Record<Kind, { label: string; plural: string; icon: IconName }> = {
  comment: { label: 'Comment', plural: 'Comments', icon: 'comment' },
  needs_work: { label: 'Needs work', plural: 'Needs work', icon: 'flag' },
  good_work: { label: 'Good work', plural: 'Good work', icon: 'thumbUp' },
};

function CategoryOptions() {
  return COMMENT_CATEGORIES.map((c) => <option key={c}>{c}</option>);
}

export function CommentsPanel() {
  const ws = useWorkspace();
  const comments = useLiveQuery(() => listComments(ws.essay.id), [ws.essay.id]);
  const ranges = commentRanges(useDoc());
  const [kind, setKind] = useState<Kind | ''>('');
  const [category, setCategory] = useState<Category | ''>('');
  const [state, setState] = useState<'open' | 'resolved' | 'all'>('open');
  const asked = useRef<HTMLLIElement>(null);
  const loaded = comments !== undefined;
  useEffect(() => void asked.current?.scrollIntoView({ block: 'nearest' }), [ws.rightItemId, loaded]);

  const placeOf = (c: EssayComment) => ranges.get(c.id)?.[0].from ?? Infinity;
  const shown = (comments ?? [])
    .filter(
      (c) =>
        c.id === ws.rightItemId ||
        ((!kind || c.kind === kind) && (!category || c.category === category) && (state === 'all' || (c.resolvedAt !== null) === (state === 'resolved'))),
    )
    // In the order of the text; those whose text is gone come last.
    .sort((a, b) => (placeOf(a) === placeOf(b) ? a.createdAt - b.createdAt : placeOf(a) - placeOf(b)));

  async function remove(comment: EssayComment) {
    const sure = await confirm({ title: 'Delete this comment?', body: 'This cannot be undone.', confirmLabel: 'Delete', danger: true });
    if (!sure) return;
    leaveListItem();
    await deleteComment(comment.id);
    ws.apply((s) => removeCommentMark(s, comment.id));
  }

  return (
    <Panel title="Comments">
      <NewComment />
      {loaded && comments.length > 0 && (
        <div className="comments-filters">
          <select className="input" aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as Kind | '')}>
            <option value="">All kinds</option>
            {Object.entries(KINDS).map(([value, { plural }]) => (
              <option key={value} value={value}>
                {plural}
              </option>
            ))}
          </select>
          <select className="input" aria-label="Status" value={state} onChange={(e) => setState(e.target.value as typeof state)}>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="all">Open and resolved</option>
          </select>
          <select className="input" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value as Category | '')}>
            <option value="">All categories</option>
            <CategoryOptions />
          </select>
        </div>
      )}
      <ul className="comments-list" aria-label="Comments">
        {shown.map((comment) => {
          const range = ranges.get(comment.id)?.[0];
          const { label, icon } = KINDS[comment.kind];
          const current = comment.id === ws.rightItemId;
          return (
            <li key={comment.id} ref={current ? asked : undefined} className="card" data-kind={comment.kind} aria-current={current || undefined}>
              <header>
                <Icon name={icon} size={16} />
                <strong>{label}</strong>
                <span className="hint">{comment.category}</span>
              </header>
              {range ? (
                <button type="button" className="comments-quote" data-tip="Show in the text" onClick={() => ws.reveal(range)}>
                  {comment.quote}
                </button>
              ) : (
                <p className="comments-quote">
                  <s>{comment.quote}</s> <em>removed</em>
                </p>
              )}
              {comment.body && <p className="comments-body">{comment.body}</p>}
              <footer>
                <Button variant="quiet" onClick={() => updateComment(comment.id, { resolvedAt: comment.resolvedAt === null ? Date.now() : null })}>
                  {comment.resolvedAt === null ? 'Resolve' : 'Reopen'}
                </Button>
                <IconButton icon="trash" label="Delete comment" onClick={() => remove(comment)} />
              </footer>
            </li>
          );
        })}
      </ul>
      {loaded && !shown.length && comments.length > 0 && <p className="empty">No comment matches these filters.</p>}
    </Panel>
  );
}

/** Unfinished comments by essay id. Kept here, because opening another panel takes the form away. */
const drafts = new Map<string, { category: Category; body: string }>();

/** Comments on the text selected in the editor. The draft stays when the selection changes. */
function NewComment() {
  const ws = useWorkspace();
  const { editor, essay } = ws;
  const [{ category, body }, setDraft] = useState(drafts.get(essay.id) ?? { category: 'General' as Category, body: '' });
  const change = (patch: Partial<{ category: Category; body: string }>) => {
    const next = { category, body, ...patch };
    drafts.set(essay.id, next);
    setDraft(next);
  };
  const selected = useEditorState({
    editor,
    selector: ({ editor: { state } }) => {
      const { from, to } = state.selection;
      const quote = state.doc.textBetween(from, to, ' ', ' ').replace(/\s+/g, ' ').trim();
      return quote ? { from, to, quote } : null;
    },
  });

  async function add(kind: Kind) {
    if (!selected) return;
    const { from, to, quote } = selected;
    const id = newId();
    if (!ws.apply((s) => addCommentMark(s, id, from, to))) return toast('An outline topic cannot have comments. Select text in the essay.');
    try {
      await createComment({ id, essayId: essay.id, kind, category, body: body.trim(), quote });
    } catch (error) {
      ws.apply((s) => removeCommentMark(s, id));
      return toast(`The comment was not saved: ${(error as Error).message}`, { tone: 'error' });
    }
    change({ body: '' });
    editor.commands.setTextSelection(to);
    // The form that had the focus goes away with the selection.
    editor.view.focus();
    ws.openRight('comments', id);
  }

  if (!selected && !body) return <p className="hint comments-hint">Select text in the essay to comment on it.</p>;
  return (
    <form
      className="card is-current comments-new"
      aria-label="New comment"
      onSubmit={(e) => {
        e.preventDefault();
        void add('comment');
      }}
    >
      {selected ? <blockquote>{selected.quote}</blockquote> : <p className="empty">Select the text this comment is about.</p>}
      <label className="field">
        Category
        <select className="input" value={category} onChange={(e) => change({ category: e.target.value as Category })}>
          <CategoryOptions />
        </select>
      </label>
      <label className="field">
        Comment
        <textarea className="input" rows={3} value={body} onChange={(e) => change({ body: e.target.value })} />
      </label>
      <div className="comments-buttons">
        <Button type="submit" variant="primary" disabled={!selected || !body.trim()}>
          Comment
        </Button>
        <Button icon="flag" disabled={!selected} onClick={() => add('needs_work')}>
          Needs work
        </Button>
        <Button icon="thumbUp" disabled={!selected} onClick={() => add('good_work')}>
          Good work
        </Button>
      </div>
    </form>
  );
}
