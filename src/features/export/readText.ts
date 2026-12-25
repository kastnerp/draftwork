import { newId } from '../../core/id';
import type { DocJSON } from '../../editor/schema';

/**
 * Plain text: every line is a paragraph, unless the file was wrapped at a fixed width, as e-mails and
 * old text files are. Then blank lines separate the paragraphs.
 */
export function readText(text: string): DocJSON {
  const lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim());
  const inner = lines.filter((line, i) => line && lines[i + 1]);
  const average = inner.reduce((sum, line) => sum + line.length, 0) / inner.length;
  const wrapped = lines.some((line, i) => !line && i > 0 && i < lines.length - 1) && average > 50 && Math.max(...inner.map((l) => l.length)) <= 100;
  const paragraphs = wrapped ? lines.join('\n').split(/\n{2,}/).map((p) => p.replaceAll('\n', ' ')) : lines;
  const content = paragraphs
    .filter((p) => p.trim())
    .map((p) => ({ type: 'paragraph', attrs: { id: newId() }, content: [{ type: 'text', text: p.trim() }] }));
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Text of a file. Falls back to Windows-1252, which older word processors write, when it is not Unicode. */
export async function decode(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
