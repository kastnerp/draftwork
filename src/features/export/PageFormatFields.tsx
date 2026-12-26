import { updateEssay } from '../../db/repo';
import { FONT_SIZES, FONTS, LINE_SPACINGS, PAGE_FORMAT, PAGE_NUMBERS, type Essay, type PageFormat } from '../../db/types';
import { useDraft } from '../../ui';

const SPACING_NAMES: Record<PageFormat['spacing'], string> = { 1: 'Single', 1.15: '1.15 lines', 1.5: '1.5 lines', 2: 'Double' };
const NUMBER_NAMES: Record<PageFormat['pageNumbers'], string> = { none: 'None', bottom: 'Bottom centre', top: 'Top right' };

/** How the exported pages of this essay look. */
export function PageFormatFields({ essay }: { essay: Essay }) {
  const format = { ...PAGE_FORMAT, ...essay.format };
  const byline = useDraft(format.byline, (value) => void updateEssay(essay.id, { 'format.byline': value }));
  const select = <K extends 'font' | 'size' | 'spacing' | 'pageNumbers'>(key: K, label: string, options: readonly PageFormat[K][], name: (value: PageFormat[K]) => string) => (
    <label className="field">
      {label}
      <select className="input" value={String(format[key])} onChange={(e) => void updateEssay(essay.id, { [`format.${key}`]: options.find((o) => String(o) === e.target.value)! })}>
        {options.map((value) => (
          <option key={value} value={value}>
            {name(value)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <div className="export-format">
        {select('font', 'Font', FONTS, String)}
        {select('size', 'Size', FONT_SIZES, (size) => `${size} pt`)}
        {select('spacing', 'Line spacing', LINE_SPACINGS, (spacing) => SPACING_NAMES[spacing])}
        {select('pageNumbers', 'Page numbers', PAGE_NUMBERS, (place) => NUMBER_NAMES[place])}
      </div>
      <label className="export-check">
        <input type="checkbox" checked={format.titlePage} onChange={(e) => void updateEssay(essay.id, { 'format.titlePage': e.target.checked })} />
        Title page
      </label>
      {format.titlePage && (
        <label className="field">
          Under the title
          <textarea className="input" rows={3} placeholder="For example your name, the course and the date" {...byline} />
        </label>
      )}
    </>
  );
}
