import { useId, useMemo, useState, type MouseEvent } from 'react';
import { MOD } from '../../app/ShortcutsDialog';
import { removeSentences } from '../../core/moves';
import { acceptRewrite, addWordings, isBlank, parseInline, removeVariant, selectVariant, updateVariant, variantsOf } from '../../core/rewrites';
import type { InlineJSON, Sentence } from '../../core/sentences';
import { DocField } from '../../editor/DocField';
import { InlineContent } from '../../editor/InlineContent';
import type { DocJSON } from '../../editor/schema';
import { Button, confirm, IconButton, toast } from '../../ui';
import { addNote, saveForLater, toggleReview } from '../../workspace/actions';
import { useWorkspace } from '../../workspace/context';
import { canSuggest, suggestWordings } from './suggest';

interface OpenSentenceProps {
  sentence: Sentence;
  onAddVariant: () => void;
  /** Puts the focus back on this sentence, or the one that took its place. */
  onRefocus: () => void;
}

/** The active sentence: its variants, and everything that can be done with it. */
export function OpenSentence({ sentence, onAddVariant, onRefocus }: OpenSentenceProps) {
  const ws = useWorkspace();
  const { warnDiscard } = ws.essay.settings;
  const group = useId();
  const { rewrite } = sentence;
  const [asking, setAsking] = useState(false);
  const variants = rewrite ? variantsOf(sentence) : [];

  async function suggest({ currentTarget }: MouseEvent) {
    if (asking) return;
    setAsking(true);
    try {
      const wordings = await suggestWordings(sentence.text);
      const stayed = document.activeElement === currentTarget;
      if (!ws.apply((s) => addWordings(s, sentence, wordings))) toast('No new wording for this sentence. Try again.');
      else if (stayed) onRefocus();
    } catch (error) {
      toast((error as Error).message, { tone: 'error' });
    } finally {
      setAsking(false);
    }
  }

  async function accept() {
    const others = variants.length - 1;
    const sure =
      !warnDiscard ||
      (await confirm({
        title: 'Accept this variant?',
        body: others === 1 ? 'The other variant is discarded.' : `The other ${others} variants are discarded.`,
        confirmLabel: 'Accept',
      }));
    if (sure) ws.apply((s) => acceptRewrite(s, sentence));
    onRefocus();
  }

  async function removeOne(index: number, blank: boolean) {
    const sure =
      blank || !warnDiscard || (await confirm({ title: 'Remove this variant?', body: 'Its text is discarded.', confirmLabel: 'Remove', danger: true }));
    if (sure && !ws.apply((s) => removeVariant(s, sentence, index))) {
      toast('Write another variant first. The essay cannot hold an empty sentence.');
    }
    onRefocus();
  }

  async function removeAll() {
    const sure =
      !rewrite ||
      !warnDiscard ||
      (await confirm({
        title: 'Delete this sentence?',
        body: `Its ${variants.length} variants are deleted with it.`,
        confirmLabel: 'Delete sentence',
        danger: true,
      }));
    if (sure) ws.apply((s) => removeSentences(s, [sentence]));
    onRefocus();
  }

  return (
    <div className="rewrite-open" data-open>
      {rewrite ? (
        <div role="radiogroup" aria-label="Variants. The chosen one is in the essay.">
          {variants.map((json, i) => (
            <Variant
              key={`${rewrite.id}:${i}`}
              sentence={sentence}
              index={i}
              json={json}
              chosen={i === rewrite.selected}
              group={group}
              onRemove={(blank) => void removeOne(i, blank)}
            />
          ))}
        </div>
      ) : (
        <button type="button" className="rewrite-row" aria-expanded="true">
          <InlineContent content={sentence.content} />
        </button>
      )}
      <div className="rewrite-actions" role="group" aria-label="Sentence actions">
        <Button icon="plus" data-tip="Enter" onClick={onAddVariant}>
          New variant
        </Button>
        {canSuggest && (
          <Button icon="pencil" data-tip="Three wordings from the model on this Mac" aria-busy={asking} onClick={(e) => void suggest(e)}>
            {asking ? 'Suggesting…' : 'Suggest'}
          </Button>
        )}
        <IconButton
          icon="check"
          label={rewrite ? 'Accept the chosen variant' : 'Accept: this sentence has no variants'}
          disabled={!rewrite}
          onClick={() => void accept()}
        />
        <IconButton icon="flag" label="Mark for review" shortcut="Alt+Shift+M" pressed={sentence.review} onClick={() => toggleReview(ws, [sentence])} />
        <IconButton icon="save" label="Save for later" shortcut="Alt+Shift+L" onClick={() => void saveForLater(ws, { sentences: [sentence] }).then(onRefocus)} />
        <IconButton icon="note" label="Add a note" shortcut="Alt+Shift+N" onClick={() => void addNote(ws, { sentences: [sentence] })} />
        <IconButton icon="stack" label="View in Reorder" onClick={() => ws.setLeft('reorder')} />
        <IconButton icon="trash" label="Delete sentence" onClick={() => void removeAll()} />
      </div>
      <p className="visually-hidden">
        Enter adds a variant, Alt+Enter chooses one, {MOD}+Enter goes to the next sentence.
      </p>
    </div>
  );
}

interface VariantProps {
  sentence: Sentence;
  index: number;
  json: InlineJSON;
  chosen: boolean;
  group: string;
  onRemove: (blank: boolean) => void;
}

function Variant({ sentence, index, json, chosen, group, onRemove }: VariantProps) {
  const { editor, apply } = useWorkspace();
  const { schema } = editor;
  const [emptied, setEmptied] = useState(false);
  const [round, setRound] = useState(0);
  const content = useMemo(() => parseInline(schema, json), [schema, json]);
  const doc = useMemo<DocJSON>(
    () => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { id: 'variant' }, content: content?.toJSON() ?? [] }] }),
    [content],
  );
  const blank = !content || isBlank(content);
  const name = `Variant ${index + 1}`;

  function onChange(next: DocJSON) {
    const inline = (next.content?.[0].content ?? []) as InlineJSON;
    const parsed = parseInline(schema, inline);
    setEmptied(chosen && (!parsed || isBlank(parsed)));
    apply((s) => updateVariant(s, sentence, index, inline), `variant:${sentence.rewrite?.id}:${index}`);
  }

  return (
    <div className="rewrite-variant" data-variant={index} data-chosen={chosen || undefined}>
      <input
        type="radio"
        name={group}
        aria-label={`Use variant ${index + 1}`}
        data-tip={blank ? 'An empty variant cannot be chosen' : 'Use this variant (Alt+Enter)'}
        checked={chosen}
        disabled={blank}
        onChange={() => apply((s) => selectVariant(s, sentence, index))}
      />
      {content ? (
        <div
          className="rewrite-field"
          onBlur={() => {
            if (!emptied) return;
            // Shows again what the essay still holds.
            setEmptied(false);
            setRound(round + 1);
          }}
        >
          <DocField key={round} inline label={name} doc={doc} onChange={onChange} placeholder="Write it another way" />
          {emptied && <p role="status">The essay keeps the last text until you write something here.</p>}
        </div>
      ) : (
        <p className="rewrite-field">This variant is damaged and cannot be shown.</p>
      )}
      <IconButton icon="close" label={`Remove variant ${index + 1}`} onClick={() => onRemove(content !== null && blank)} />
    </div>
  );
}
