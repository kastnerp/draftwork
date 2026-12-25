import { STAGE_NAMES, type Stage } from '../../core/outline';
import type { Essay, SavedList } from '../../db/types';
import type { DocJSON } from '../../editor/schema';
import { plural } from '../../ui/format';
import { docText } from '../home/library';

export interface ListedSection {
  topicId: string;
  title: string;
  summary: string;
  stage: Stage | null;
  keywords: string[];
}

export interface ListedEssay {
  essay: Essay;
  /** The essay itself is on the list, not only sections of it. */
  whole: boolean;
  sections: ListedSection[];
}

/** An essay's own status, in the words used for sections. */
export const essayStage = ({ status }: Essay): Stage => (({ not_started: 'todo', in_progress: 'draft', complete: 'done' }) as const)[status];

/** Reads stored JSON, like the search, so one damaged essay cannot stop a list. */
const sectionsOf = (doc: DocJSON): ListedSection[] =>
  (doc.content ?? []).flatMap((node) => {
    if (node.type !== 'outlineTopic') return [];
    const { id, summary = '', stage = null, keywords = [] } = node.attrs ?? {};
    return [{ topicId: id, title: docText(node), summary, stage, keywords }];
  });

type Rule = Pick<SavedList, 'scope' | 'stages' | 'keywords'>;

/** What a list holds now: any of its statuses, and all of its keywords. */
export function findListed({ scope, stages, keywords }: Rule, essays: Essay[]): ListedEssay[] {
  const wanted = keywords.map((k) => k.toLowerCase());
  const fits = (stage: Stage | null, has: string[]) => {
    const own = has.map((k) => k.toLowerCase());
    return (!stages.length || (stage !== null && stages.includes(stage))) && wanted.every((k) => own.includes(k));
  };
  return essays.flatMap((essay) => {
    const whole = scope !== 'sections' && fits(essayStage(essay), essay.keywords ?? []);
    const sections = scope === 'essays' ? [] : sectionsOf(essay.doc).filter((s) => fits(s.stage, s.keywords));
    return whole || sections.length ? [{ essay, whole, sections }] : [];
  });
}

const SCOPES: Record<SavedList['scope'], string> = { all: 'Essays and sections', essays: 'Essays', sections: 'Sections' };
export const SCOPE_NAMES = Object.entries(SCOPES) as [SavedList['scope'], string][];

/** The rule of a list in one sentence. */
export function describe({ scope, stages, keywords }: Rule): string {
  const parts = [
    stages.length && `with the status ${stages.map((s) => STAGE_NAMES[s]).join(' or ')}`,
    keywords.length && `with ${keywords.length === 1 ? 'the keyword' : 'the keywords'} ${keywords.join(', ')}`,
  ].filter(Boolean);
  return `${SCOPES[scope]} ${parts.join(' and ')}`.trim() + '.';
}

export function countListed(found: ListedEssay[]): string {
  const essays = found.filter((f) => f.whole).length;
  const sections = found.reduce((n, f) => n + f.sections.length, 0);
  return [essays && plural(essays, 'essay'), sections && plural(sections, 'section')].filter(Boolean).join(' and ');
}
