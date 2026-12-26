import type { Node } from '@tiptap/pm/model';
import type { ILevelsOptions, IParagraphOptions, ParagraphChild } from 'docx';
import type { Run } from '../references/styles';
import type { Manuscript } from './manuscript';

/** Twentieths of a point: half an inch. */
const STEP = 720;
const HANG = 360;
/** Word knows nine list levels. */
const DEEPEST = 8;
/** The text area of an A4 page in pixels, 96 to the inch. The height leaves room for a caption. */
const PAGE = { width: 600, height: 800 };

/** A Word file with real footnotes, headings and lists. The library is large, so it loads on first use. */
export async function writeDocx({ title, blocks, cite, bibliography, format, pictures }: Manuscript): Promise<Blob> {
  const { AlignmentType, Document, ExternalHyperlink, Footer, FootnoteReferenceRun, Header, HeadingLevel, ImageRun, LevelFormat, Packer, PageNumber, Paragraph, TextRun, VerticalAlignSection } =
    await import('docx');

  const footnotes: Record<string, { children: InstanceType<typeof Paragraph>[] }> = {};
  const numbering: { reference: string; levels: ILevelsOptions[] }[] = [];
  const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];

  const styled = (runs: Run[], marks = {}) => runs.map(({ text, italic }) => new TextRun({ text, ...marks, ...(italic && { italics: true }) }));

  function inline(block: Node): ParagraphChild[] {
    const out: ParagraphChild[] = [];
    block.forEach((node) => {
      const has = (name: string) => node.marks.find((m) => m.type.name === name);
      const marks = { ...(has('bold') && { bold: true }), ...(has('italic') && { italics: true }), ...(has('underline') && { underline: {} }) };
      const link = has('link');
      if (link && node.isText) {
        out.push(new ExternalHyperlink({ link: link.attrs.href, children: [new TextRun({ text: node.text!, ...marks, style: 'Hyperlink' })] }));
      } else if (node.isText) out.push(new TextRun({ text: node.text!, ...marks }));
      else if (node.type.name === 'hardBreak') out.push(new TextRun({ break: 1 }));
      else if (node.type.name === 'citation') out.push(...styled(cite(node), marks));
      else if (node.type.name === 'footnote') {
        const id = Object.keys(footnotes).length + 1;
        footnotes[id] = { children: [new Paragraph({ children: [new TextRun({ text: ` ${node.attrs.text}` })] })] };
        out.push(new FootnoteReferenceRun(id));
      }
    });
    return out;
  }

  /** Each list has its own numbering, so a second list starts again and `start` is kept. */
  function newList(ordered: boolean, start: number): string {
    const reference = `list-${numbering.length + 1}`;
    const levels = Array.from({ length: DEEPEST + 1 }, (_, level) => ({
      level,
      start,
      format: ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
      text: ordered ? `%${level + 1}.` : ['•', '◦', '▪'][level % 3],
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: STEP * (level + 1), hanging: HANG } } },
    }));
    numbering.push({ reference, levels });
    return reference;
  }

  function picture({ attrs }: Node, left: number): InstanceType<typeof Paragraph>[] {
    const image = pictures.get(attrs.imageId);
    const out: InstanceType<typeof Paragraph>[] = [];
    const place = { alignment: AlignmentType.CENTER, indent: left ? { left } : undefined };
    if (image) {
      const scale = Math.min(1, (PAGE.width - left / 15) / image.width, PAGE.height / image.height);
      const run = new ImageRun({
        type: image.src.startsWith('data:image/png') ? 'png' : 'jpg',
        data: image.src,
        transformation: { width: Math.round(image.width * scale), height: Math.round(image.height * scale) },
        altText: { name: attrs.caption || 'Picture', description: attrs.alt || attrs.caption },
      });
      out.push(new Paragraph({ ...place, keepNext: !!attrs.caption, spacing: { line: 240 }, children: [run] }));
    }
    if (attrs.caption) out.push(new Paragraph({ ...place, style: 'Caption', children: [new TextRun(attrs.caption)] }));
    return out;
  }

  /** `left` is the indent that lists and quotes around the block have added up to. */
  function block(node: Node, left: number, depth: number, first: IParagraphOptions = {}): InstanceType<typeof Paragraph>[] {
    const children: Node[] = [];
    node.forEach((child) => children.push(child));
    const name = node.type.name;

    if (name === 'image') return picture(node, left);
    if (node.isTextblock) {
      const heading = name === 'heading' ? { heading: headings[node.attrs.level - 1] } : {};
      return [new Paragraph({ indent: left ? { left } : undefined, ...heading, ...first, children: inline(node) })];
    }
    if (name === 'bulletList' || name === 'orderedList') {
      const level = Math.min(depth, DEEPEST);
      const reference = newList(name === 'orderedList', node.attrs.start ?? 1);
      const indent = { left: left + STEP, hanging: HANG };
      return children.flatMap((item) => within(item, left + STEP, depth + 1, { numbering: { reference, level }, indent }));
    }
    if (name === 'taskList') {
      return children.flatMap((item) => {
        const box = new TextRun({ text: item.attrs.checked ? '☑ ' : '☐ ' });
        const [head, ...rest] = Array.from({ length: item.childCount }, (_, i) => item.child(i));
        return [
          new Paragraph({ indent: { left: left + STEP, hanging: HANG }, children: [box, ...inline(head)] }),
          ...rest.flatMap((child) => block(child, left + STEP, depth + 1)),
        ];
      });
    }
    return within(node, name === 'blockquote' ? left + STEP : left, depth);
  }

  /** The children of a block; `first` goes to the first of them, which carries the bullet or number. */
  function within(node: Node, left: number, depth: number, first?: IParagraphOptions) {
    const out: InstanceType<typeof Paragraph>[] = [];
    node.forEach((child, _offset, i) => out.push(...block(child, left, depth, i ? undefined : first)));
    return out;
  }

  const titleLine = new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] });
  const children = [...(format.titlePage ? [] : [titleLine]), ...blocks.flatMap((node) => block(node, 0, 0))];
  if (bibliography.entries.length) {
    children.push(
      new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(bibliography.heading)] }),
      ...bibliography.entries.map((runs) => new Paragraph({ indent: { left: STEP, hanging: STEP }, children: styled(runs) })),
    );
  }

  const { font } = format;
  /** Word counts in half points. The sizes keep their proportions to the text. */
  const scaled = (at12: number) => Math.round((at12 * format.size) / 12);
  const heading = (size: number, italics = false) => ({
    run: { font, size, bold: true, italics, color: '000000' },
    paragraph: { spacing: { before: 280, after: 120 }, keepNext: true },
  });
  const pageNumber = (alignment: 'center' | 'right') => ({ children: [new Paragraph({ alignment, spacing: { line: 240, after: 0 }, children: [new TextRun({ children: [PageNumber.CURRENT] })] })] });
  const numbered = {
    ...(format.pageNumbers === 'bottom' && { footers: { default: new Footer(pageNumber('center')) } }),
    ...(format.pageNumbers === 'top' && { headers: { default: new Header(pageNumber('right')) } }),
  };
  /** Counted as page 1, without showing its number. */
  const titlePage = {
    properties: { verticalAlign: VerticalAlignSection.CENTER },
    children: [titleLine, ...format.byline.split('\n').map((line) => new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun(line)] }))],
  };
  return Packer.toBlob(
    new Document({
      title,
      creator: '',
      footnotes,
      numbering: { config: numbering },
      styles: {
        default: {
          document: { run: { font, size: scaled(24) }, paragraph: { spacing: { line: 240 * format.spacing, after: 160 } } },
          title: { run: { font, size: scaled(36), bold: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { after: 320 } } },
          heading1: heading(scaled(30)),
          heading2: heading(scaled(26)),
          heading3: heading(scaled(24), true),
          footnoteText: { run: { font, size: scaled(20) }, paragraph: { spacing: { line: 240, after: 60 } } },
        },
        paragraphStyles: [
          { id: 'Caption', name: 'caption', basedOn: 'Normal', next: 'Normal', run: { size: scaled(20) }, paragraph: { spacing: { line: 240, after: 240 } } },
        ],
      },
      sections: format.titlePage ? [titlePage, { ...numbered, children }] : [{ ...numbered, children }],
    }),
  );
}
