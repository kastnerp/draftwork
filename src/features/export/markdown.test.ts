import type { Node } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { bold, br, cite, comment, h, image, li, note, p, quote, random, review, rewrite, stateOf, t, topic, ul } from '../../core/__tests__/helpers';
import type { Reference } from '../../db/types';
import { parseDoc, schema } from '../../editor/schema';
import { manuscript } from './manuscript';
import { decode, readText } from './readText';
import { readMarkdown } from './readMarkdown';
import { writeMarkdown } from './writeMarkdown';

const { marks, nodes } = schema;
const italic = marks.italic.create();
const underline = marks.underline.create();
const link = (href: string) => marks.link.create({ href });
const lee = { id: 'lee', type: 'book', title: 'Paths_and*roads', authors: [{ given: 'Ann', family: 'Lee' }], year: '2019', container: '', publisher: 'North', volume: '', issue: '', pages: '', doi: '', url: '', accessed: '', tags: [] } satisfies Reference;

const write = (...content: Node[]) => writeMarkdown(manuscript({ name: 'My essay', citationStyle: 'apa' }, stateOf(...content).doc, [lee]));
const body = (...content: Node[]) => write(...content).replace('# My essay\n\n', '').trimEnd();
/** Structure and text letter by letter, without ids. The marks on a space say nothing: Markdown cannot end one there. */
function plain(node: Node): unknown {
  if (node.isText) return [...node.text!].map((c) => (c === ' ' ? c : [c, ...node.marks.map((m) => m.type.name + (m.attrs.href ?? ''))].join(' ')));
  const children: unknown[] = [];
  node.forEach((child) => children.push(...[plain(child)].flat(child.isText ? 1 : 0)));
  const { id: _, ...attrs } = node.attrs;
  return [node.type.name, attrs, node.isInline ? node.marks.map((m) => m.type.name + (m.attrs.href ?? '')) : [], children];
}
const read = (text: string) => parseDoc(readMarkdown(text).doc);
const shape = (text: string) => read(text).toString();
/** Blocks one below the other, with the description and the caption of a picture. */
function pictured(text: string) {
  const { doc, pictures } = readMarkdown(text);
  const lines: string[] = [];
  parseDoc(doc).descendants((node) => {
    if (node.type.name === 'image') lines.push(`${pictures.get(node.attrs.imageId)}|${node.attrs.alt}|${node.attrs.caption}`);
    else if (node.isTextblock) lines.push(`${node.type.name}: ${node.textContent}`);
    if (node.type.name === 'image') pictures.delete(node.attrs.imageId);
  });
  return { lines, unread: pictures.size };
}
const [A, B] = ['data:image/png;base64,AAAA', 'data:image/jpeg;base64,BBB='];

describe('writeMarkdown', () => {
  it('leaves out topics, comments, review marks, variants and blank paragraphs', () => {
    const text = body(topic('t', 'Secret plan'), p('a', t('One.', rewrite('r', ['One.', 'Uno.'])), ' ', t('Two.', comment('c'), review)), p('b'), p('c', 'Three.'));
    expect(text).toBe('One. Two.\n\nThree.');
  });

  it('writes blocks', () => {
    const tasks = nodes.taskList.create({ id: 'k' }, [
      nodes.taskItem.create({ id: 'k1', checked: true }, p('k2', 'Done')),
      nodes.taskItem.create({ id: 'k3' }, p('k4', 'Open')),
    ]);
    const steps = nodes.orderedList.create({ id: 'o', start: 3 }, [li('o1', p('o2', 'Third'), p('o3', 'More')), li('o4', p('o5', 'Fourth'), ul('u', li('u1', p('u2', 'Inner'))))]);
    expect(body(h('h', 'Part'), quote('q', p('q1', 'Said.'), p('q2', 'Twice.')), steps, tasks)).toBe(
      '## Part\n\n> Said.\n>\n> Twice.\n\n3. Third\n\n   More\n4. Fourth\n\n   - Inner\n\n- [x] Done\n- [ ] Open',
    );
  });

  it('writes marks that overlap and moves spaces out of them', () => {
    expect(body(p('a', t('bold ', bold), t('both', bold, italic), t(' slanted', italic), '.'))).toBe('**bold *both*** *slanted*.');
    expect(body(p('a', t(' on', bold), t(' site ', bold, link('https://a.b/c_(d)')), 'end'))).toBe('**on [site](<https://a.b/c_(d)>)** end');
    expect(body(p('a', t('low', underline)))).toBe('<u>low</u>');
  });

  it('leaves out a first heading that repeats the title', () => {
    expect(write(topic('t', 'Plan'), nodes.heading.create({ id: 'h', level: 1 }, schema.text('My essay')), p('a', 'One.'), h('g', 'My essay'))).toBe('# My essay\n\nOne.\n\n## My essay\n');
    expect(body(nodes.heading.create({ id: 'h', level: 2 }, [schema.text('My essay'), note('Thanks.')]), p('a', 'One.'))).toBe('## My essay[^1]\n\nOne.\n\n[^1]: Thanks.');
  });

  it('keeps neighbouring lists, a last # and marks inside a word', () => {
    const tasks = nodes.taskList.create({ id: 'k' }, [nodes.taskItem.create({ id: 'k1', checked: true }, p('k2', 'done')), nodes.taskItem.create({ id: 'k3' }, p('k4', 'todo'))]);
    const steps = (id: string, text: string) => nodes.orderedList.create({ id, start: 1 }, [li(`${id}1`, p(`${id}2`, text))]);
    const content = [
      h('h', 'With # hash ##'),
      p('a', t('Note:', bold), 'no space, un', t('believ', bold), 'able and x', t('(y)', italic), 'z.'),
      ul('u', li('u1', p('u2', 'plain'))),
      tasks,
      ul('v', li('v1', p('v2', 'again'), steps('m', 'one'), steps('n', 'two'))),
    ];
    const text = write(...content);
    expect(text).toContain('**Note:**&#110;o space');
    expect(plain(read(text))).toEqual(plain(nodes.doc.create(null, content)));
  });

  it('escapes text that would turn into formatting', () => {
    expect(body(p('a', '# 5 * 3_x [y] <b> &amp; `z`'), p('b', '1. No list'), p('c', '- dash', br(), '> next'))).toBe(
      '\\# 5 \\* 3\\_x \\[y\\] \\<b> \\&amp; \\`z\\`\n\n1\\. No list\n\n\\- dash\\\n\\> next',
    );
  });

  it('writes citations, footnotes and the bibliography', () => {
    expect(write(p('a', 'Said', note('First.'), ' ', cite('lee'), '.', note('See *this*.')))).toBe(
      '# My essay\n\nSaid[^1] (Lee, 2019).[^2]\n\n## References\n\nLee, A. (2019). *Paths\\_and\\*roads*. North.\n\n[^1]: First.\n\n[^2]: See \\*this\\*.\n',
    );
  });
});

describe('readMarkdown', () => {
  it('takes the title from a leading heading', () => {
    expect(readMarkdown('# My *title*\n\nText.').title).toBe('My title');
    expect(readMarkdown('Text.\n\n# Later').title).toBeNull();
    expect(read('').childCount).toBe(1);
  });

  it('reads headings, joined lines, breaks and rules', () => {
    expect(shape('## Two ##\nOne\ntwo.\n\n---\n\nThree\\\nfour  \nfive\n\nUnder\n-----\n\n##### Deep')).toBe(
      'doc(heading("Two"), paragraph("One two."), paragraph("Three", hardBreak, "four", hardBreak, "five"), heading("Under"), heading("Deep"))',
    );
  });

  it('reads nested, loose and task lists', () => {
    expect(shape('- a\n    - b\n- c\n\n  more\n\n* d\n\n3) x\n4) y\ntext')).toBe(
      'doc(bulletList(listItem(paragraph("a"), bulletList(listItem(paragraph("b")))), listItem(paragraph("c"), paragraph("more"))), bulletList(listItem(paragraph("d"))), orderedList(listItem(paragraph("x")), listItem(paragraph("y text"))))',
    );
    const tasks = read('- [ ] a\n- [X] b').firstChild!;
    expect([tasks.type.name, tasks.child(0).attrs.checked, tasks.child(1).attrs.checked]).toEqual(['taskList', false, true]);
    expect(shape('- # Head\n- > quote')).toBe('doc(bulletList(listItem(paragraph("Head")), listItem(paragraph, blockquote(paragraph("quote")))))');
  });

  it('does not take prose for a list', () => {
    expect(shape('It was in\n1984. Then\n* rest')).toBe('doc(paragraph("It was in 1984. Then"), bulletList(listItem(paragraph("rest"))))');
    expect(shape('-not a list, *not closed')).toBe('doc(paragraph("-not a list, *not closed"))');
  });

  it('reads emphasis as CommonMark does', () => {
    expect(shape('***a* b** c')).toBe('doc(paragraph(bold(italic("a")), bold(" b"), " c"))');
    expect(shape('snake_case_name and _it_')).toBe('doc(paragraph("snake_case_name and ", italic("it")))');
    expect(shape('2 * 3 * 4 and **un*even**')).toBe('doc(paragraph("2 * 3 * 4 and ", bold("un*even")))');
  });

  it('reads links, and keeps only the words of unsafe ones and images', () => {
    const doc = read('[a *b*](https://x.y/z_(1) "T") [bad](javascript:alert(1)) ![pic](p.png) <https://q.r>');
    expect(doc.textContent).toBe('a b bad pic https://q.r');
    const hrefs: string[] = [];
    doc.descendants((n) => void n.marks.forEach((m) => m.type.name === 'link' && hrefs.push(m.attrs.href)));
    expect(hrefs).toEqual(['https://x.y/z_(1)', 'https://x.y/z_(1)', 'https://q.r']);
  });

  it('keeps HTML, code and tables as text', () => {
    expect(read('<script>x</script> `a*b*` &lt;ok&gt;\n\n```js\nlet a;\n\n# no\n```\n\n| a | b |').textContent).toBe('<script>x</script> a*b* <ok>let a;# no| a | b |');
  });

  it('reads footnotes, and leaves those nothing refers to in the text', () => {
    const doc = read('One[^a] two.\n\n[^a]: The *first*\n  goes on.\n\n[^b]: Lost?');
    expect(doc.toString()).toBe('doc(paragraph("One", footnote, " two."), paragraph("[^b]: Lost?"))');
    expect(doc.firstChild!.child(1).attrs.text).toBe('The first goes on.');
  });

  it('puts a picture where one can stand, with the text around it in order', () => {
    expect(pictured(`See ![a *map*](${A}), **bold ![](${B} "T") end**\n\n![One](${A})\n![Two](<${B}>)`).lines).toEqual([
      'paragraph: See', `${A}|a map|`, 'paragraph: , bold', `${B}||`, 'paragraph: end', `${A}|One|`, `${B}|Two|`,
    ]);
    expect(pictured(`# Title ![a](${A})\n\n- ![b](${A})\n- [ ] x ![c](${A})\n\n> ![d](${A}) y\n\n[![e](${A})](https://a.b) <img src="${B}" alt="f">`).lines).toEqual([
      `${A}|a|`, 'paragraph: ', `${A}|b|`, 'paragraph: [ ] x', `${A}|c|`, `${A}|d|`, 'paragraph: y', `${A}|e|`, `${B}|f|`,
    ]);
  });

  it('takes a caption only from a line of its own in italics', () => {
    expect(pictured(`![a](${A})\\\n*A \\*map\\**\n\n![b](${B}) Text with **bold**.`).lines).toEqual([`${A}|a|A *map*`, `${B}|b|`, 'paragraph: Text with bold.']);
  });

  it('finds pictures by name', () => {
    expect(pictured(`One ![][image1] two[^1].\n\n![Image2]\n\n![x][none]\n\n[^1]: Note ![in it][image1].\n\n[image1]: <${A}>\n[image2]: ${B} "T"`)).toEqual({
      lines: ['paragraph: One', `${A}||`, 'paragraph: two.', `${B}|Image2|`, 'paragraph: ![x][none]'],
      unread: 0,
    });
  });

  it('leaves addresses in code as text, and counts pictures that have no place', () => {
    const code = `\`![x](${A})\` and\n\n\`\`\`\n[y]: ${B}\n\`\`\``;
    expect(pictured(code)).toEqual({ lines: [`paragraph: ![x](${A}) and`, `paragraph: [y]: ${B}`], unread: 0 });
    const doc = read(`Text[^1] and [a link](${A}).\n\n[^1]: See ![a map](${B}).\n\n[unused]: ${A}`);
    expect([doc.textContent, doc.firstChild!.child(1).attrs.text]).toEqual(['Text and a link.', 'See a map.']);
    expect(pictured(`Text[^1] and [a link](${A}).\n\n[^1]: See ![a map](${B}).\n\n[unused]: ${A}`).unread).toBe(3);
    const long = A + 'A'.repeat(1000);
    expect(pictured(`\`${long}\` <a href="${long}">b</a>`)).toEqual({ lines: [`paragraph: ${long} <a href="">b</a>`], unread: 1 });
  });

  it('finds pictures however they are written', () => {
    const drawing = "data:image/svg+xml,%3Csvg%20transform=rotate(4)%3E";
    expect(pictured(`<img alt="Growth > 5%" src="${A}">\n\n![b](${B} =100x200)\n\n![c](${drawing})\n\n![][d] ![][e]\n\n> [d]: ${A}\n\n[e]:\n  <${B}>`)).toEqual({
      lines: [`${A}|Growth > 5%|`, `${B}|b|`, `${drawing}|c|`, `${A}||`, `${B}||`],
      unread: 0,
    });
  });

  it('can leave out an address that stands alone, and keeps the lines around definitions apart', () => {
    const long = A + 'A'.repeat(1000);
    for (const text of [`One.\n\n${long}`, `- ${long}\n- b`, `# ${long}`, `x **${long}** y`, `[${long}](https://a.b)`]) expect(pictured(text).unread, text).toBe(1);
    expect(pictured(`One.\n\n[a]: ${A}\nTwo ![][a]`).lines).toEqual(['paragraph: One.', 'paragraph: Two', `${A}||`]);
    expect(pictured(`> \`\`\`\n> [y]: ${A}\n> \`\`\``)).toEqual({ lines: [`paragraph: [y]: ${A}`], unread: 0 });
  });

  it('reads drawings with apostrophes, and tags with a stray quote', () => {
    const drawing = "data:image/svg+xml,%3Csvg xmlns='http://a.b' width='8'%3E";
    const encoded = drawing.replaceAll(' ', '%20');
    expect(pictured(`<img src="${drawing}" alt="c">\n\n![d](${encoded})\n\n<img alt=it's src="${A}">`).lines).toEqual([`${drawing}|c|`, `${encoded}|d|`, `${A}||`]);
  });

  it('takes the title from a heading that a picture stands above or in', () => {
    for (const text of [`![a](${A})\n\n# Title\n\nText.`, `# ![a](${A}) Title\n\nText.`]) {
      expect(readMarkdown(text).title).toBe('Title');
      expect(pictured(text).lines).toEqual([`${A}|a|`, 'paragraph: Text.']);
    }
  });
});

it('gives back captions and descriptions, without a last line break that nobody sees', () => {
  const words = ['A river ', ' ', '*a* _b_ **', '[c](d) ![e][f] ]', '\\', 'g \\', '"h" <u>i</u> <j', 'k\n l', '&amp; `m` ~n~', '1. o', '# p #', '- ', '[^1]', '![', 'q.', '(r)', '!', 'data:image/png;base64,AAAA'];
  const pairs = words.flatMap((caption) => words.map((alt) => [caption, alt]));
  const pictures = pairs.map(([caption, alt], i) => nodes.image.create({ id: `i${i}`, imageId: 'x', caption, alt }));
  const written = manuscript({ name: 'T', citationStyle: 'apa' }, stateOf(...pictures, quote('q', image('a', 'In *a* quote ', 'x'))).doc, [], [{ id: 'x', src: A, width: 1, height: 1 }]);
  const tidy = (text: string) => text.replace('\n', '').trim();
  expect(written.blocks[0].attrs).toMatchObject({ caption: 'A river', alt: 'A river' });
  expect(pictured(writeMarkdown(written))).toEqual({ lines: [...pairs.map(([caption, alt]) => `${A}|${tidy(alt)}|${tidy(caption)}`), `${A}||In *a* quote`], unread: 0 });
});

it('gives back what it wrote', () => {
  const words = ['one', 'two*', '_three', 'four.', '[five]', '1.', '#six', '`seven', 'a\\b', '&amp;', '<u>', '~', '-', '>'];
  const all = [bold, italic, underline, link('https://a.b/c'), link('https://a.b/(d)')];
  for (let seed = 0; seed < 400; seed++) {
    const { int, chance, pick } = random(seed);
    const text = () => Array.from({ length: 1 + int(3) }, () => pick(words)).join(' ');
    const inline = () => {
      const out: Node[] = [];
      for (let i = 0; i <= int(4); i++) {
        const applied = all.filter((_, at) => chance(0.4) && (at < 3 || at === 3 + (seed % 2)));
        // One mark that ends where another begins, inside a word, has no reliable Markdown form, so a space comes between.
        const alone = !applied.length || !out[out.length - 1]?.marks.length;
        if (i && !(alone && chance(0.5))) out.push(schema.text(' ', out[out.length - 1].marks.filter((m) => applied.some((a) => a.eq(m)))));
        out.push(chance(0.1) ? note('A *note*.') : schema.text(text(), applied));
      }
      return nodes.doc.create(null, p('x', ...out)).firstChild!.content;
    };
    const para = (id: string) => nodes.paragraph.create({ id }, inline());
    const block = (id: string): Node =>
      pick([
        () => para(id),
        () => nodes.heading.create({ id, level: 2 + int(2) }, inline()),
        () => quote(id, para(`${id}a`), para(`${id}b`)),
        () => ul(id, li(`${id}a`, para(`${id}b`), nodes.orderedList.create({ id: `${id}c`, start: 1 + int(9) }, [li(`${id}d`, para(`${id}e`))])), li(`${id}f`, para(`${id}g`))),
      ])();
    const before = manuscript({ name: 'T', citationStyle: 'apa' }, stateOf(para('0'), block('1'), para('2'), block('3')).doc, []);
    const { title, doc } = readMarkdown(writeMarkdown(before));
    expect(title).toBe('T');
    expect(plain(parseDoc(doc)), `seed ${seed}\n${writeMarkdown(before)}`).toEqual(plain(nodes.doc.create(null, before.blocks)));
  }
});

describe('plain text', () => {
  const paragraphs = (text: string) => parseDoc(readText(text)).content.content.map((n) => n.textContent);

  it('makes a paragraph of each line', () => {
    expect(paragraphs('\ufeffOne.\r\n\r\nTwo *as is*.\nThree.\n')).toEqual(['One.', 'Two *as is*.', 'Three.']);
    expect(paragraphs('')).toEqual(['']);
  });

  it('joins lines that were wrapped at a fixed width', () => {
    const line = 'These words are about as long as a line in an old text file.';
    expect(paragraphs(`${line}\n${line}\nEnd.\n\nNext one.`)).toEqual([`${line} ${line} End.`, 'Next one.']);
    expect(paragraphs(`${line}\n${line}`)).toEqual([line, line]);
  });

  it('decodes Unicode and older files', async () => {
    expect(await decode(new Blob(['Zoë']))).toBe('Zoë');
    expect(await decode(new Blob([new Uint8Array([0x5a, 0x6f, 0xeb, 0x92])]))).toBe('Zoë’');
    expect(await decode(new Blob([new Uint8Array([0xff, 0xfe, 0x5a, 0])]))).toBe('Z');
  });
});
