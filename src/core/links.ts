import { Fragment, type Node } from '@tiptap/pm/model';

const SAFE = new Set(['http:', 'https:', 'mailto:']);

export function isSafeUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    return SAFE.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/** Turns what a person typed into a safe absolute URL, or null when it is not one. */
export function normalizeLink(input: string): string | null {
  const url = input.trim();
  if (!url) return null;
  if (isSafeUrl(url)) return url;
  // "javascript:..." has a scheme already, "example.com:8080/x" does not.
  if (/^[a-z][a-z0-9+-]*:(?!\d)/i.test(url)) return null;
  const guess = /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
  return isSafeUrl(guess) && /[^/]\.[^/]|localhost/.test(guess) ? guess : null;
}

/** Drops link marks whose target is not http, https or mailto. */
export function withoutUnsafeLinks(content: Fragment): Fragment {
  const out: Node[] = [];
  content.forEach((node) => {
    const marks = node.marks.filter((m) => m.type.name !== 'link' || isSafeUrl(m.attrs.href));
    const next = node.isLeaf ? node : node.copy(withoutUnsafeLinks(node.content));
    out.push(marks.length === node.marks.length ? next : next.mark(marks));
  });
  return Fragment.from(out);
}
