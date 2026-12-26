import type { Node } from '@tiptap/pm/model';
import { EditorContent, useEditor } from '@tiptap/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { deleteVersion, listVersions } from '../../db/repo';
import type { Version } from '../../db/types';
import { draftExtensions } from '../../editor/extensions';
import { parseDoc } from '../../editor/schema';
import { Button, confirm, Dialog, Menu, Panel, toast } from '../../ui';
import { dateTime } from '../../ui/format';
import { useWorkspace } from '../../workspace/context';
import { leaveListItem } from '../../workspace/focus';
import { VersionChanges } from './VersionChanges';
import './versions.css';

const label = (version: Version) => version.name ?? dateTime(version.createdAt);

export function VersionsPanel() {
  const { essay, editor, snapshot, replaceDoc } = useWorkspace();
  const versions = useLiveQuery(() => listVersions(essay.id), [essay.id]);
  const [open, setOpen] = useState<{ version: Version; changes: boolean } | null>(null);
  const saving = useRef(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = (new FormData(form).get('name') as string).trim();
    // The second click of a double click comes before or just after the first version is stored.
    if (saving.current) return;
    saving.current = true;
    try {
      const [newest] = await listVersions(essay.id);
      const same = newest && JSON.stringify(newest.doc) === JSON.stringify(editor.getJSON());
      if (same && !name) return toast('This text is saved as a version already.');
      await snapshot('Saved by you', name || undefined);
      form.reset();
    } finally {
      saving.current = false;
    }
  }

  async function restore(version: Version) {
    // Checked first, so a damaged version leaves the essay and the list alone.
    const doc = readVersion(version);
    if (!doc) return toast('This version is damaged and cannot be restored.', { tone: 'error' });
    await snapshot(`Before restoring “${label(version)}”`);
    replaceDoc(doc.toJSON());
    setOpen(null);
    toast('Version restored. The text you had is kept as a version too.');
  }

  async function remove(version: Version) {
    const sure = await confirm({
      title: 'Delete this version?',
      body: `“${label(version)}” is deleted for good. The essay does not change.`,
      confirmLabel: 'Delete version',
      danger: true,
    });
    if (!sure) return;
    leaveListItem();
    await deleteVersion(version.id);
  }

  return (
    <Panel title="Versions">
      <form className="versions-save" onSubmit={(e) => void save(e)}>
        <label className="field">
          Name (optional)
          <input className="input" name="name" placeholder="For example: first full draft" autoComplete="off" />
        </label>
        <Button type="submit" icon="save">
          Save version
        </Button>
      </form>

      {versions?.length === 0 && (
        <p className="empty">No versions yet. One is also saved by itself before a larger change, such as accepting all rewrites or restoring a version.</p>
      )}
      <ul className="rows versions-list" aria-label="Saved versions">
        {versions?.map((version) => (
          <li key={version.id}>
            <button type="button" className="versions-open" onClick={() => setOpen({ version, changes: false })}>
              <strong>{label(version)}</strong>
              <span className="hint">{version.name ? `${version.reason}, ${dateTime(version.createdAt)}` : version.reason}</span>
            </button>
            <Menu
              label={`Actions for ${label(version)}`}
              items={[
                { label: 'Preview', icon: 'eye', onSelect: () => setOpen({ version, changes: false }) },
                { label: 'Compare with the text now', icon: 'versions', onSelect: () => setOpen({ version, changes: true }) },
                { label: 'Restore', icon: 'undo', onSelect: () => void restore(version) },
                { label: 'Delete', icon: 'trash', danger: true, onSelect: () => void remove(version) },
              ]}
            />
          </li>
        ))}
      </ul>

      {open && (
        <Dialog
          title={label(open.version)}
          wide
          onClose={() => setOpen(null)}
          footer={
            <>
              <Button onClick={() => setOpen(null)}>Close</Button>
              <Button variant="primary" onClick={() => void restore(open.version)}>
                Restore this version
              </Button>
            </>
          }
        >
          <div className="switch" role="group" aria-label="What to show">
            <button type="button" aria-pressed={!open.changes} onClick={() => setOpen({ ...open, changes: false })}>
              This version
            </button>
            <button type="button" aria-pressed={open.changes} onClick={() => setOpen({ ...open, changes: true })}>
              Changes since then
            </button>
          </div>
          <VersionView {...open} now={editor.state.doc} />
        </Dialog>
      )}
    </Panel>
  );
}

function readVersion(version: Version): Node | null {
  try {
    return parseDoc(version.doc);
  } catch {
    return null;
  }
}

function VersionView({ version, changes, now }: { version: Version; changes: boolean; now: Node }) {
  const doc = useMemo(() => readVersion(version), [version]);
  if (!doc) return <p>This version is damaged and cannot be shown.</p>;
  return changes ? <VersionChanges before={doc} after={now} /> : <ReadOnlyDoc doc={doc} />;
}

/** A read-only editor, so citations and footnotes look the same as in the essay. */
function ReadOnlyDoc({ doc }: { doc: Node }) {
  const extensions = useMemo(() => draftExtensions(), []);
  const editor = useEditor({
    extensions,
    content: doc.toJSON(),
    editable: false,
    editorProps: { attributes: { class: 'document', role: 'document', 'aria-label': 'Text of this version', tabindex: '0' } },
  });
  return <EditorContent editor={editor} className="versions-preview" />;
}
