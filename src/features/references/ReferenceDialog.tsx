import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { normalizeLink } from '../../core/links';
import { createReference, updateReference } from '../../db/repo';
import type { Reference } from '../../db/types';
import { Button, confirm, Dialog, IconButton, toast } from '../../ui';
import type { NewReference } from './bibtex';
import { normalizeDoi } from './styles';
import { parseTags } from './tags';

type TextField = Exclude<keyof NewReference, 'type' | 'authors' | 'tags'>;

const TYPES: Record<Reference['type'], { name: string; fields: [TextField, string][] }> = {
  book: {
    name: 'Book or chapter',
    fields: [
      ['year', 'Year'],
      ['publisher', 'Publisher'],
      ['container', 'In the book (for a chapter)'],
      ['pages', 'Pages (for a chapter)'],
    ],
  },
  article: {
    name: 'Article',
    fields: [
      ['year', 'Year'],
      ['container', 'Journal or magazine'],
      ['volume', 'Volume'],
      ['issue', 'Issue'],
      ['pages', 'Pages'],
    ],
  },
  website: {
    name: 'Website',
    fields: [
      ['year', 'Year'],
      ['container', 'Website name'],
      ['accessed', 'Date you read it'],
    ],
  },
};

const BLANK: NewReference = {
  type: 'book',
  title: '',
  authors: [{ given: '', family: '' }],
  year: '',
  container: '',
  publisher: '',
  volume: '',
  issue: '',
  pages: '',
  doi: '',
  url: '',
  accessed: '',
  tags: [],
};

/** Adds a reference, or edits the one given. */
export function ReferenceDialog({ reference, onClose }: { reference?: Reference; onClose: () => void }) {
  const form = useId();
  const [start] = useState(() => {
    const from = reference ?? BLANK;
    return { ...from, authors: from.authors.length ? from.authors : BLANK.authors };
  });
  const [draft, setDraft] = useState<NewReference>(start);
  const [tags, setTags] = useState(start.tags.join(', '));
  const [errors, setErrors] = useState<Partial<Record<TextField, string>>>({});
  const set = (patch: Partial<NewReference>) => setDraft((d) => ({ ...d, ...patch }));
  const setAuthor = (at: number, patch: Partial<Reference['authors'][number]>) =>
    set({ authors: draft.authors.map((a, i) => (i === at ? { ...a, ...patch } : a)) });

  async function leave() {
    const changed = JSON.stringify([draft, tags]) !== JSON.stringify([start, start.tags.join(', ')]);
    if (changed && !(await confirm({ title: 'Discard your changes?', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const [url, doi] = [normalizeLink(draft.url), normalizeDoi(draft.doi)];
    const wrong: typeof errors = {};
    if (!draft.title.trim()) wrong.title = 'Enter a title.';
    if (draft.url.trim() && !url) wrong.url = 'This is not a web address.';
    if (draft.doi.trim() && !doi) wrong.doi = 'A DOI looks like 10.1000/182.';
    setErrors(wrong);
    const [first] = Object.keys(wrong);
    if (first) return document.getElementById(`${form}-${first}`)?.focus();

    const next: NewReference = {
      ...draft,
      title: draft.title.trim(),
      authors: draft.authors.filter((a) => a.given.trim() || a.family.trim()),
      url: url ?? '',
      doi: doi ?? '',
      tags: parseTags(tags),
    };
    try {
      await (reference ? updateReference(reference.id, next) : createReference(next));
      onClose();
    } catch (error) {
      toast(`The reference was not saved: ${(error as Error).message}`, { tone: 'error' });
    }
  }

  const input = (name: TextField, label: string, extra?: ReactNode) => (
    <label key={name} className="field">
      {label}
      <input
        id={`${form}-${name}`}
        className="input"
        type={name === 'accessed' && /^(\d{4}-\d{2}-\d{2})?$/.test(draft.accessed) ? 'date' : 'text'}
        value={draft[name]}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] && `${form}-${name}-error`}
        onChange={(e) => set({ [name]: e.target.value })}
      />
      {errors[name] && (
        <span id={`${form}-${name}-error`} className="reference-error">
          {errors[name]}
        </span>
      )}
      {extra}
    </label>
  );

  return (
    <Dialog
      title={reference ? 'Edit reference' : 'Add a reference'}
      wide
      onClose={leave}
      footer={
        <>
          <Button onClick={leave}>Cancel</Button>
          <Button variant="primary" type="submit" form={form}>
            Save
          </Button>
        </>
      }
    >
      <form id={form} className="reference-form" onSubmit={save} noValidate>
        <label className="field">
          Type
          <select className="input" value={draft.type} onChange={(e) => set({ type: e.target.value as Reference['type'] })}>
            {Object.entries(TYPES).map(([type, { name }]) => (
              <option key={type} value={type}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="is-full">{input('title', 'Title')}</div>
        <fieldset className="reference-authors is-full">
          <legend>Authors</legend>
          {draft.authors.map((author, i) => (
            <div key={i}>
              <input
                className="input"
                aria-label={`First name of author ${i + 1}`}
                placeholder="First name"
                value={author.given}
                onChange={(e) => setAuthor(i, { given: e.target.value })}
              />
              <input
                className="input"
                aria-label={`Last name of author ${i + 1}, or an organisation`}
                placeholder="Last name, or an organisation"
                value={author.family}
                onChange={(e) => setAuthor(i, { family: e.target.value })}
              />
              <IconButton
                icon="close"
                label={`Remove author ${i + 1}`}
                onClick={() => set({ authors: draft.authors.length > 1 ? draft.authors.filter((_, at) => at !== i) : BLANK.authors })}
              />
            </div>
          ))}
          <Button variant="quiet" icon="plus" onClick={() => set({ authors: [...draft.authors, { given: '', family: '' }] })}>
            Add author
          </Button>
        </fieldset>
        {TYPES[draft.type].fields.map(([name, label]) => input(name, label))}
        {input('doi', 'DOI')}
        {input('url', 'Web address')}
        <label className="field">
          Tags, separated by commas
          <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
      </form>
    </Dialog>
  );
}
