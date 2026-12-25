import { docStats } from '../../core/stats';
import { plural } from '../../ui/format';
import { useDoc, useWorkspace } from '../../workspace/context';
import './goals.css';

/** Word count and goal under the text. The bar stays when both are hidden, because the text tools sit on it. */
export function GoalIndicator() {
  const { essay, openRight } = useWorkspace();
  const { words } = docStats(useDoc());
  const { target, display } = essay.goal;
  const showBar = target > 0 && (display === 'both' || display === 'progress');
  const showCount = display === 'both' || display === 'count';

  return (
    <footer className="goal-bar">
      {(showBar || showCount) && (
        <button type="button" data-tip="Info and goals" onClick={() => openRight('info')}>
          {showBar && <progress aria-label="Word goal" max={target} value={Math.min(words, target)} data-reached={words >= target || undefined} />}
          {showCount && <span>{target > 0 ? `${words.toLocaleString()} of ${plural(target, 'word')}` : plural(words, 'word')}</span>}
        </button>
      )}
    </footer>
  );
}
