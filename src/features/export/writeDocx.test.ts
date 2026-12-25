import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { bold, br, cite, comment, h, image, li, note, p, quote, rewrite, stateOf, t, topic, ul } from '../../core/__tests__/helpers';
import type { Reference } from '../../db/types';
import { schema } from '../../editor/schema';
import { fileName } from './files';
import { manuscript } from './manuscript';
import { writeDocx } from './writeDocx';

const lee: Reference = { id: 'lee', type: 'book', title: 'Paths', authors: [{ given: 'Ann', family: 'Lee' }], year: '2019', container: '', publisher: 'North', volume: '', issue: '', pages: '', doi: '', url: '', accessed: '', tags: [] };
const link = schema.marks.link.create({ href: 'https://a.b/?x=1&y=2' });
const ordered = (id: string, start: number, ...items: Parameters<typeof ul>[1][]) => schema.nodes.orderedList.create({ id, start }, items);

let folder = '';
/** One part of the file, with each paragraph on its own line. */
const part = (name: string, file = 'a.docx') => execFileSync('unzip', ['-p', join(folder, file), `word/${name}`], { encoding: 'utf8' }).replaceAll('</w:p>', '</w:p>\n');
const texts = (xml: string) => xml.split('\n').map((line) => [...line.matchAll(/<w:t[ >][^<]*?>?([^<>]*)<\/w:t>/g)].map((m) => m[1]).join(''));

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'draftwork-'));
  const { doc } = stateOf(
    topic('t', 'Secret plan'),
    h('h', 'Part & parcel'),
    p('a', t('One.', rewrite('r', ['One.', 'Uno.']), comment('c')), note('A note.'), ' Bold ', t('word', bold), br(), t('site', link), ' ', cite('lee'), '.', note('Another.')),
    quote('q', p('q1', 'Quoted.')),
    ordered('o', 3, li('o1', p('o2', 'Third'), ul('u', li('u1', p('u2', 'Inner'))))),
    ordered('v', 1, li('v1', p('v2', 'First again'))),
    schema.nodes.taskList.create({ id: 'k' }, schema.nodes.taskItem.create({ id: 'k1', checked: true }, p('k2', 'Done'))),
  );
  const blob = await writeDocx(manuscript({ name: 'Rivers', citationStyle: 'chicago' }, doc, [lee]));
  writeFileSync(join(folder, 'a.docx'), new Uint8Array(await blob.arrayBuffer()));
});
afterAll(() => rmSync(folder, { recursive: true }));

it('writes the text, the citation and the bibliography without planning or variants', () => {
  expect(texts(part('document.xml')).filter(Boolean)).toEqual([
    'Rivers', 'Part &amp; parcel', 'One. Bold wordsite (Lee 2019).', 'Quoted.', 'Third', 'Inner', 'First again', '☑ Done', 'References', 'Lee, Ann. 2019. Paths. North.',
  ]);
});

it('uses real footnotes, headings, links and separate numbering', () => {
  const xml = part('document.xml');
  expect(xml.match(/<w:footnoteReference /g)).toHaveLength(2);
  expect(texts(part('footnotes.xml')).filter((s) => s.trim())).toEqual([' A note.', ' Another.']);
  expect(xml).toContain('<w:pStyle w:val="Heading2"/>');
  expect(xml).toContain('<w:hyperlink ');
  expect(part('_rels/document.xml.rels')).toContain('x=1&amp;y=2');
  const numbers = [...xml.matchAll(/<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d+)"\/>/g)].map((m) => m.slice(1));
  expect(numbers.map(([level]) => level)).toEqual(['0', '1', '0']);
  expect(new Set(numbers.map(([, id]) => id)).size).toBe(3);
  expect(part('numbering.xml')).toContain('<w:start w:val="3"/>');
});

it('writes pictures with their captions, and pages the way the writer chose', async () => {
  const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const { doc } = stateOf(p('a', 'Text.'), image('pic', 'A river'), image('lost', 'Only words'));
  const essay = { name: 'Rivers', citationStyle: 'apa' as const, format: { font: 'Georgia' as const, size: 14 as const, spacing: 2 as const, titlePage: true, byline: 'Ann Lee\nCourse', pageNumbers: 'bottom' as const } };
  const blob = await writeDocx(manuscript(essay, doc, [], [{ id: 'file-pic', src, width: 1200, height: 400 }]));
  writeFileSync(join(folder, 'b.docx'), new Uint8Array(await blob.arrayBuffer()));
  const xml = part('document.xml', 'b.docx');
  expect(texts(xml).filter(Boolean)).toEqual(['Rivers', 'Ann Lee', 'Course', 'Text.', 'A river', 'Only words']);
  // 600 pixels wide, in units of 1/914400 inch.
  expect(xml).toContain('<wp:extent cx="5715000" cy="1905000"/>');
  expect(xml.match(/<w:sectPr/g)).toHaveLength(2);
  expect(xml.match(/<w:footerReference/g)).toHaveLength(1);
  const styles = part('styles.xml', 'b.docx');
  expect(styles).toMatch(/<w:docDefaults>.*Georgia.*<w:sz w:val="28"\/>.*w:line="480"/s);
  expect(part('styles.xml')).toMatch(/<w:docDefaults>.*Times New Roman.*<w:sz w:val="24"\/>.*w:line="360"/s);
});

it('makes file names that every system accepts', () => {
  expect(['A/B: "C"?', '  ..', 'Why?', 'x'.repeat(300)].map(fileName).map((n) => n.slice(0, 121))).toEqual(['A B C', 'Essay', 'Why', 'x'.repeat(120)]);
});
