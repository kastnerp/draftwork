import type { FormEvent } from 'react';
import { STAGE_NAMES, STAGES, type Stage } from '../../core/outline';
import type { SavedList } from '../../db/types';
import { Button, Dialog } from '../../ui';
import { parseTags } from '../references/tags';
import { SCOPE_NAMES } from './find';

type Fields = Omit<SavedList, 'id' | 'createdAt'>;

/** A new list starts as the one most writers want first: everything that still needs work. */
const NEW: Fields = { name: '', scope: 'all', stages: ['todo', 'draft'], keywords: [] };

export function ListDialog({ list, onSubmit, onClose }: { list?: SavedList; onSubmit: (fields: Fields) => Promise<unknown>; onClose: () => void }) {
  const { name, scope, stages, keywords } = list ?? NEW;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await onSubmit({
      name: (data.get('name') as string).trim() || 'Untitled list',
      scope: data.get('scope') as SavedList['scope'],
      stages: data.getAll('stage') as Stage[],
      keywords: parseTags(data.get('keywords') as string),
    });
    onClose();
  }

  return (
    <Dialog
      title={list ? 'Edit list' : 'New list'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="saved-list">
            {list ? 'Save' : 'Create list'}
          </Button>
        </>
      }
    >
      <form id="saved-list" className="list-form" onSubmit={save}>
        <label className="field">
          Name
          <input className="input" name="name" defaultValue={name} placeholder="Still needs work" autoComplete="off" required />
        </label>
        <label className="field">
          Look for
          <select className="input" name="scope" defaultValue={scope}>
            {SCOPE_NAMES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>With one of these statuses</legend>
          {STAGES.map((stage) => (
            <label key={stage}>
              <input type="checkbox" name="stage" value={stage} defaultChecked={stages.includes(stage)} /> {STAGE_NAMES[stage]}
            </label>
          ))}
        </fieldset>
        <p className="hint">With none ticked, the status does not matter.</p>
        <label className="field">
          With all of these keywords, separated by commas
          <input className="input" name="keywords" defaultValue={keywords.join(', ')} placeholder="Any" autoComplete="off" />
        </label>
      </form>
    </Dialog>
  );
}
