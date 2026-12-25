import type { Run } from './styles';

export function Runs({ runs }: { runs: Run[] }) {
  return runs.map(({ text, italic }, i) => (italic ? <em key={i}>{text}</em> : <span key={i}>{text}</span>));
}
