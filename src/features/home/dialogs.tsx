import { useId, useState } from 'react';
import type { Folder } from '../../db/types';
import { Button, Dialog } from '../../ui';
import { folderRows } from './library';

interface NameDialogProps {
  title: string;
  initial?: string;
  confirmLabel: string;
  onSubmit: (name: string) => Promise<unknown>;
  onClose: () => void;
}

/** Asks for the name of an essay or a folder. */
export function NameDialog({ title, initial = '', confirmLabel, onSubmit, onClose }: NameDialogProps) {
  const form = useId();
  const [name, setName] = useState(initial);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form={form} disabled={!name.trim()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        id={form}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          await onSubmit(name.trim());
          onClose();
        }}
      >
        <label className="field">
          Name
          <input className="input" value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} />
        </label>
      </form>
    </Dialog>
  );
}

interface MoveDialogProps {
  name: string;
  folders: Folder[];
  folderId: string | null;
  onMove: (folderId: string | null) => Promise<unknown>;
  onClose: () => void;
}

export function MoveDialog({ name, folders, folderId, onMove, onClose }: MoveDialogProps) {
  const [target, setTarget] = useState(folderId ?? '');
  return (
    <Dialog
      title={`Move “${name}”`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onMove(target || null).then(onClose)}>
            Move
          </Button>
        </>
      }
    >
      <label className="field">
        Folder
        <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">No folder</option>
          {folderRows(folders).map(({ folder, depth }) => (
            <option key={folder.id} value={folder.id}>
              {'\u2003'.repeat(depth) + folder.name}
            </option>
          ))}
        </select>
      </label>
    </Dialog>
  );
}
