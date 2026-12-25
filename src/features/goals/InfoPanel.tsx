import { docStats } from '../../core/stats';
import { updateEssay } from '../../db/repo';
import type { Essay } from '../../db/types';
import { Panel, useDraft } from '../../ui';
import { dateTime, plural } from '../../ui/format';
import { useDoc, useWorkspace } from '../../workspace/context';
import { parseTags } from '../references/tags';
import './goals.css';

const DISPLAY: Record<Essay['goal']['display'], string> = {
  both: 'Words and progress',
  progress: 'Progress only',
  count: 'Words only',
  hidden: 'Nothing',
};

/** Words a minute: average silent reading of English non-fiction (Brysbaert, 2019). */
const READING_SPEED = 238;

/** A whole number of words; anything else means no goal. */
const readTarget = (field: HTMLInputElement) => Math.max(0, Math.floor(field.valueAsNumber || 0));

export function InfoPanel() {
  const { essay } = useWorkspace();
  const stats = docStats(useDoc());
  const { goal } = essay;
  const keywords = useDraft((essay.keywords ?? []).join(', '), (value) => void updateEssay(essay.id, { keywords: parseTags(value) }));

  return (
    <Panel title="Info and goals">
      <dl className="goal-stats">
        <Stat label="Words" value={stats.words.toLocaleString()} />
        <Stat label="Characters" value={stats.characters.toLocaleString()} />
        <Stat label="Sentences" value={stats.sentences.toLocaleString()} />
        <Stat label="Paragraphs" value={stats.paragraphs.toLocaleString()} />
        <Stat label="Reading time" value={`${Math.ceil(stats.words / READING_SPEED)} min`} />
      </dl>
      <p className="hint">Outline topics, citations and footnotes are not counted.</p>

      <section className="goal-form" aria-label="Word goal">
        <h3>Word goal</h3>
        <label className="field">
          Words to reach
          <input
            className="input"
            type="number"
            min={0}
            step={1}
            placeholder="No goal"
            // Not controlled: the stored record comes back too late for fast typing.
            defaultValue={goal.target || ''}
            onChange={(e) => updateEssay(essay.id, { 'goal.target': readTarget(e.target) })}
            onBlur={(e) => void (e.target.value = String(readTarget(e.target) || ''))}
          />
        </label>
        {goal.target > 0 && (
          <p role="status">
            {stats.words < goal.target
              ? `${plural(goal.target - stats.words, 'word')} to go.`
              : stats.words === goal.target
                ? 'Goal reached.'
                : `Goal reached, ${plural(stats.words - goal.target, 'word')} over.`}
          </p>
        )}
        <label className="field">
          Show under the text
          <select
            className="input"
            value={goal.display}
            onChange={(e) => updateEssay(essay.id, { 'goal.display': e.target.value as Essay['goal']['display'] })}
          >
            {Object.entries(DISPLAY).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <label className="field goal-keywords">
        Keywords, separated by commas
        <input className="input" placeholder="For saved lists and search" autoComplete="off" {...keywords} />
      </label>

      <dl className="goal-stats">
        <Stat label="Created" value={dateTime(essay.createdAt)} />
        <Stat label="Last changed" value={dateTime(essay.updatedAt)} />
      </dl>
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
