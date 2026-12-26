import type { Stage, TopicColor } from '../core/outline';
import type { DocJSON } from '../editor/schema';

export type EssayStatus = 'not_started' | 'in_progress' | 'complete';
export const STATUS_NAMES: Record<EssayStatus, string> = { not_started: 'Not started', in_progress: 'In progress', complete: 'Complete' };
export type CitationStyle = 'apa' | 'mla' | 'chicago';

export const FONTS = ['Times New Roman', 'Georgia', 'Garamond', 'Arial', 'Calibri'] as const;
export const FONT_SIZES = [10, 11, 12, 14] as const;
export const LINE_SPACINGS = [1, 1.15, 1.5, 2] as const;
export const PAGE_NUMBERS = ['none', 'bottom', 'top'] as const;

/** How exported pages look. It does not change the text on screen. */
export interface PageFormat {
  font: (typeof FONTS)[number];
  /** In points. */
  size: (typeof FONT_SIZES)[number];
  spacing: (typeof LINE_SPACINGS)[number];
  titlePage: boolean;
  /** Lines under the title on the title page, such as a name, a course and a date. */
  byline: string;
  pageNumbers: (typeof PAGE_NUMBERS)[number];
}
export const PAGE_FORMAT: PageFormat = { font: 'Times New Roman', size: 12, spacing: 1.5, titlePage: false, byline: '', pageNumbers: 'none' };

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
  /** Missing in essays from before there were keywords. */
  keywords?: string[];
  /** Only what differs from PAGE_FORMAT. */
  format?: Partial<PageFormat>;
}

/** A picture in the text. Never changed once stored, so versions and copies can share it. */
export interface StoredImage {
  id: string;
  /** A data URL: PNG or JPEG. */
  src: string;
  width: number;
  height: number;
}

/** A saved filter over all essays and their sections. */
export interface SavedList {
  id: string;
  name: string;
  scope: 'all' | 'essays' | 'sections';
  /** Empty means any. */
  stages: Stage[];
  /** All of them must be there. */
  keywords: string[];
  createdAt: number;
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
