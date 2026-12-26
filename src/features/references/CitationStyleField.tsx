import { updateEssay } from '../../db/repo';
import type { CitationStyle } from '../../db/types';
import { useWorkspace } from '../../workspace/context';
import { STYLES } from './styles';

/** The citation style of the open essay. */
export function CitationStyleField() {
  const { essay } = useWorkspace();
  return (
    <label className="field">
      Citation style
      <select
        className="input"
        value={essay.citationStyle}
        onChange={(e) => updateEssay(essay.id, { citationStyle: e.target.value as CitationStyle })}
      >
        {Object.entries(STYLES).map(([style, { name }]) => (
          <option key={style} value={style}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
