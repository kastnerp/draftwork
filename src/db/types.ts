import type { TopicColor } from '../core/outline';
import type { DocJSON } from '../editor/schema';

export type EssayStatus = 'not_started' | 'in_progress' | 'complete';
export const STATUS_NAMES: Record<EssayStatus, string> = { not_started: 'Not started', in_progress: 'In progress', complete: 'Complete' };
export type CitationStyle = 'apa' | 'mla' | 'chicago';

export interface Essay {
  id: string;
  name: string;
  folderId: string | null;
  status: EssayStatus;
  starred: boolean;
  trashedAt: number | null;
  createdAt: number;
  updatedAt: number;
  /** Goes up by one with every saved text change. Saving against an old revision is a conflict. */
  revision: number;
  doc: DocJSON;
  wordCount: number;
  /** A target of 0 means no goal. */
  goal: { target: number; display: 'both' | 'progress' | 'count' | 'hidden' };
  settings: { copySelected: boolean; warnDiscard: boolean; outlineColors: boolean };
  citationStyle: CitationStyle;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  color: TopicColor;
  createdAt: number;
}

export interface NoteLink {
  essayId: string;
  /** Id of the block the note belongs to. */
  anchorId?: string;
  quote?: string;
}

export interface Note {
  id: string;
  title: string;
  body: DocJSON;
  tags: string[];
  links: NoteLink[];
  pinned: boolean;
  kind: 'note' | 'saved';
  createdAt: number;
  updatedAt: number;
}

export interface Version {
  id: string;
  essayId: string;
  name: string | null;
  /** Shown to the writer, for example "Before accepting all rewrites". */
  reason: string;
  doc: DocJSON;
  createdAt: number;
}

export const COMMENT_CATEGORIES = [
  'General',
  'Ideas',
  'Organization',
  'Voice',
  'Word choice',
  'Sentence fluency',
  'Spelling and grammar',
] as const;

/** Named EssayComment because the DOM already has a global Comment type. */
export interface EssayComment {
  /** Also the id of the `comment` mark in the document. */
  id: string;
  essayId: string;
  kind: 'comment' | 'needs_work' | 'good_work';
  category: (typeof COMMENT_CATEGORIES)[number];
  body: string;
  quote: string;
  resolvedAt: number | null;
  createdAt: number;
}

export interface Reference {
  id: string;
  type: 'book' | 'article' | 'website';
  title: string;
  authors: { given: string; family: string }[];
  year: string;
  container: string;
  publisher: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url: string;
  accessed: string;
  tags: string[];
}
