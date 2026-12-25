import { STAGE_NAMES, STAGES, type Stage } from '../../core/outline';
import './labels.css';

/** Filled further the further a section is, so it does not depend on colour. */
const SIGNS: Record<Stage, string> = { todo: '○', draft: '◐', done: '●' };

export function StageLabel({ stage }: { stage: Stage }) {
  return (
    <span className="stage" data-stage={stage}>
      <span aria-hidden="true">{SIGNS[stage]}</span> {STAGE_NAMES[stage]}
    </span>
  );
}

export function StageOptions() {
  return (
    <>
      <option value="">No status</option>
      {STAGES.map((stage) => (
        <option key={stage} value={stage}>
          {STAGE_NAMES[stage]}
        </option>
      ))}
    </>
  );
}

export const Keywords = ({ keywords = [] }: { keywords?: string[] }) =>
  keywords.map((keyword) => (
    <span key={keyword} className="keyword">
      {keyword}
    </span>
  ));
