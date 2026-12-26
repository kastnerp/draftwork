import { useEditorState } from '@tiptap/react';
import { readability, type Issue, type IssueKind } from '../../core/readability';
import { sentenceAt } from '../../core/sentences';
import { Button, Panel } from '../../ui';
import { plural, shorten } from '../../ui/format';
import { useActiveSentence, useDoc, useWorkspace } from '../../workspace/context';
import { keepFocus, leaveListItem } from '../../workspace/focus';
import { replaceRanges } from '../produce/find';
import { readabilityOptions, setReadability } from './highlights';
import './readability.css';

const KINDS: { kind: IssueKind; label: string; hint: string }[] = [
  { kind: 'veryHard', label: 'Very hard sentences', hint: 'Split them, or cut what is not needed.' },
  { kind: 'hard', label: 'Hard sentences', hint: 'Shorter words or a full stop may help.' },
  { kind: 'weak', label: 'Weak wording', hint: 'Adverbs, passive voice and qualifiers.' },
  { kind: 'simpler', label: 'Simpler wording', hint: 'Words with a plainer alternative.' },
];

const TARGETS = [
  [6, 'Grade 6: everyone'],
  [9, 'Grade 9: general readers'],
  [12, 'Grade 12: students'],
  [15, 'Grade 15: specialists'],
] as const;

export function ReadabilityPanel() {
  const ws = useWorkspace();
  const { editor } = ws;
  const doc = useDoc();
  const active = useActiveSentence();
  const { on, hidden, target } = useEditorState({ editor, selector: (s) => readabilityOptions(s.editor.state) });
  const { grade, issues } = readability(doc, target);

  const shown = issues.filter((i) => !hidden.includes(i.kind));
  const here = active ? shown.filter((i) => i.from < active.to && i.to > active.from) : [];
  // One stop per sentence, because all its issues are listed together.
  const before = shown.findLast((i) => i.from < (active?.from ?? 0));
  const after = shown.find((i) => i.from >= (active?.to ?? 0));

  const go = (issue: Issue | undefined) => {
    const sentence = issue && sentenceAt(editor.state.doc, issue.from);
    if (sentence) ws.activate(sentence);
  };

  function replace({ from, to, text, fix }: Issue) {
    leaveListItem();
    ws.apply((state) => (state.doc.textBetween(from, to) === text ? replaceRanges(state, [{ from, to }], fix!) : null));
  }

  function rewrite() {
    // Where there is no room for both, Rewrite would open behind this panel.
    if (matchMedia('(max-width: 1180px)').matches) ws.openRight(null);
    ws.setLeft('rewrite');
    requestAnimationFrame(() => keepFocus(editor));
  }

  return (
    <Panel title="Readability">
      <p className="readability-grade">
        <strong>{grade === null ? 'No text yet' : `Grade ${grade}`}</strong>
        {grade !== null && <span>{grade <= target ? 'Within your target' : 'Above your target'}</span>}
      </p>
      <label className="field">
        Write for
        <select className="input" value={target} onChange={(e) => setReadability(editor.view, { target: Number(e.target.value) })}>
          {TARGETS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className="readability-toggle">
        <input type="checkbox" role="switch" checked={on} onChange={(e) => setReadability(editor.view, { on: e.target.checked })} />
        Show highlights in the text
      </label>
      <ul className="readability-kinds" aria-label="What to look for">
        {KINDS.map(({ kind, label, hint }) => (
          <li key={kind}>
            <input
              id={`readability-${kind}`}
              type="checkbox"
              checked={!hidden.includes(kind)}
              aria-describedby={`readability-${kind}-hint`}
              onChange={(e) => setReadability(editor.view, { hidden: e.target.checked ? hidden.filter((k) => k !== kind) : [...hidden, kind] })}
            />
            <label htmlFor={`readability-${kind}`}>
              <span className={`issue issue-${kind}`}>{label}</span>
            </label>
            <span className="readability-count">{issues.filter((i) => i.kind === kind).length}</span>
            <p id={`readability-${kind}-hint`} className="hint">
              {hint}
            </p>
          </li>
        ))}
      </ul>

      <section className="readability-here" aria-label="This sentence">
        <h3>This sentence</h3>
        {active && <p className="readability-quote">{shorten(active.text)}</p>}
        {here.length > 0 ? (
          <ul className="rows">
            {here.map((issue) => (
              <li key={`${issue.kind}:${issue.from}:${issue.note}`}>
                {issue.kind === 'hard' || issue.kind === 'veryHard' ? (
                  <>
                    <span>{issue.note}</span>
                    <Button onClick={rewrite}>Rewrite</Button>
                  </>
                ) : (
                  <>
                    <span>
                      <span className={`issue issue-${issue.kind}`}>{issue.text}</span> {issue.fix === undefined && issue.note}
                    </span>
                    {issue.fix !== undefined && <Button onClick={() => replace(issue)}>Use “{issue.fix}”</Button>}
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{shown.length ? 'No suggestions here.' : 'No suggestions in this essay.'}</p>
        )}
        <div className="readability-steps">
          <Button icon="arrowUp" disabled={!before} onClick={() => go(before)}>
            Previous
          </Button>
          <Button icon="arrowDown" disabled={!after} onClick={() => go(after)}>
            Next
          </Button>
          <span role="status">{plural(shown.length, 'suggestion')}</span>
        </div>
      </section>
      <p className="hint">
        Suggestions, not rules, and for English only. The grade is the Automated Readability Index: it looks at the length of words and sentences, not at what they say.
      </p>
    </Panel>
  );
}
