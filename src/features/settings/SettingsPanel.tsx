import { updateEssay } from '../../db/repo';
import type { Essay } from '../../db/types';
import { Panel } from '../../ui';
import { useWorkspace } from '../../workspace/context';
import { CitationStyleField } from '../references/CitationStyleField';
import './settings.css';

const OPTIONS: { key: keyof Essay['settings']; label: string; hint: string }[] = [
  { key: 'copySelected', label: 'Start a new variant from the current text', hint: 'When off, a new variant starts empty.' },
  { key: 'warnDiscard', label: 'Ask before discarding variants', hint: 'When accepting, or when removing a variant or a rewritten sentence.' },
  { key: 'outlineColors', label: 'Show section colours', hint: 'In Outline, in Reorder and in the text.' },
];

/** Settings of this essay only. */
export function SettingsPanel() {
  const { essay } = useWorkspace();
  return (
    <Panel title="Settings">
      <p className="hint">These apply to this essay only.</p>
      <ul className="settings-list">
        {OPTIONS.map(({ key, label, hint }) => (
          <li key={key}>
            {/* Not controlled: the stored record comes back a moment after the click. */}
            <input
              id={`setting-${key}`}
              type="checkbox"
              defaultChecked={essay.settings[key]}
              aria-describedby={`setting-${key}-hint`}
              onChange={(e) => updateEssay(essay.id, { [`settings.${key}`]: e.target.checked })}
            />
            <label htmlFor={`setting-${key}`}>{label}</label>
            <p id={`setting-${key}-hint`} className="hint">
              {hint}
            </p>
          </li>
        ))}
      </ul>
      <CitationStyleField />
    </Panel>
  );
}
