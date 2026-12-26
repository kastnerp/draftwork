/** One line-icon set, drawn on a 20 x 20 grid. */
const PATHS = {
  home: 'M3 9.5 10 4l7 5.5M5 8.2V16h10V8.2M8.5 16v-4h3v4',
  star: 'm10 3.2 2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7L3.2 8.2l4.7-.7z',
  clock: 'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M10 6.5V10l2.5 1.5',
  stack: 'M4 5h12M4 8.5h12M4 12h12M4 15.5h7',
  folder: 'M3 5.5h5l1.5 2H17v8H3z',
  note: 'M4 3.5h12v9l-4 4H4zM16 12.5h-4v4M7 7h6M7 10h4',
  book: 'M10 5.5C8.5 4.3 6 4 3.5 4.5v11c2.5-.5 5-.2 6.5 1 1.5-1.2 4-1.5 6.5-1v-11C14 4 11.5 4.3 10 5.5v11',
  trash: 'M4 6h12M8 6V4h4v2M5.5 6l.7 10.5h7.6L14.5 6M8.5 9v4.5M11.5 9v4.5',
  search: 'M8.8 3.8a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12.5 12.5l4 4',
  plus: 'M10 4v12M4 10h12',
  close: 'm5 5 10 10M15 5 5 15',
  check: 'm4 10.5 4 4 8-9',
  more: 'M3.9 10a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M9.4 10a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M14.9 10a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0',
  chevronDown: 'm5 8 5 5 5-5',
  chevronRight: 'm8 5 5 5-5 5',
  arrowUp: 'M10 16V4M5 9l5-5 5 5',
  arrowDown: 'M10 4v12M5 11l5 5 5-5',
  drag: 'M6.9 5a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M6.9 10a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M6.9 15a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M11.9 5a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M11.9 10a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M11.9 15a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0',
  pencil: 'm4 16 .8-3.5L13.5 3.8l2.7 2.7-8.7 8.7zM11.5 5.8l2.7 2.7',
  link: 'M8.5 11.5a3 3 0 0 0 4.3.2l2.7-2.7a3 3 0 0 0-4.3-4.3l-1 1M11.5 8.5a3 3 0 0 0-4.3-.2L4.5 11a3 3 0 0 0 4.3 4.3l1-1',
  bold: 'M6 4h5a3 3 0 0 1 0 6H6zM6 10h6a3 3 0 0 1 0 6H6z',
  italic: 'M8 4h6M6 16h6M11.5 4l-3 12',
  underline: 'M6 4v5a4 4 0 0 0 8 0V4M5 16.5h10',
  heading: 'M5 4v12M15 4v12M5 10h10',
  paragraph: 'M14.5 4H8.5a3 3 0 0 0 0 6H11M11 4v12.5M14 4v12.5',
  bulletList: 'M8 5.5h8M8 10h8M8 14.5h8M4 5.5h.01M4 10h.01M4 14.5h.01',
  orderedList: 'M9 5.5h7M9 10h7M9 14.5h7M3.5 4.5 5 4v4M3.5 12.5c.5-1 2.3-.6 2 .5L3.5 16h2.3',
  checkList: 'M10 6h6M10 14h6M3.5 6 5 7.5 7.5 4.5M3.5 14 5 15.5 7.5 12.5',
  quote: 'M8 6c-2.5.8-4 2.8-4 5.5V14h4v-4H5.5M16 6c-2.5.8-4 2.8-4 5.5V14h4v-4h-2.5',
  footnote: 'M4 6h7M7.5 6v10M14 4l1.5-.7V9',
  comment: 'M3.5 4.5h13v9H10l-3.5 3v-3h-3z',
  versions: 'M4.5 7A6.5 6.5 0 1 1 3.5 10M4 3.5V7h3.5M10 6.5V10l2.5 1.5',
  download: 'M10 3.5v9M6 8.5l4 4 4-4M4 16.5h12',
  upload: 'M10 12.5v-9M6 7.5l4-4 4 4M4 16.5h12',
  settings: 'M3.5 6h7M14.5 6h2M3.5 14h2M9.5 14h7M12.5 4v4M7.5 12v4',
  target: 'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6M10 10h.01',
  glasses: 'M2.5 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M11.5 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M8.5 11.5a1.6 1.6 0 0 1 3 0M2.7 11 4.5 5.5M17.3 11l-1.8-5.5',
  pin: 'M7 3.5h6M8 3.5v5l-2.5 3h9l-2.5-3v-5M10 11.5v5',
  flag: 'M5 17V4c3-1.5 6 1.5 10 0v7.5c-4 1.5-7-1.5-10 0',
  save: 'M5.5 3.5h9v13L10 13l-4.5 3.5z',
  undo: 'M7 5 4 8l3 3M4 8h7.5a4 4 0 0 1 0 8H8',
  redo: 'm13 5 3 3-3 3M16 8H8.5a4 4 0 0 0 0 8H12',
  eye: 'M2.5 10C4.5 6.7 7 5 10 5s5.5 1.7 7.5 5c-2 3.3-4.5 5-7.5 5s-5.5-1.7-7.5-5M10 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4',
  keyboard: 'M2.5 5.5h15v9h-15zM5.5 8.5h.01M8.5 8.5h.01M11.5 8.5h.01M14.5 8.5h.01M6.5 11.7h7',
  tag: 'M3.5 3.5h6.5l6.5 6.5-6.5 6.5L3.5 10zM7 7h.01',
  copy: 'M7 7h9.5v9.5H7zM13 7V3.5H3.5V13H7',
  thumbUp: 'M4 9h3v7.5H4zM7 9l3-5.5c1.3 0 2 .8 1.7 2.3L11.2 8h4.3l-1 7c-.2 1-.8 1.5-1.8 1.5H7',
  warning: 'M10 3.5 17.5 16.5h-15zM10 8v4M10 14.3h.01',
  image: 'M3 4.5h14v11H3zM3.5 14l4-4.5 3 3 2.5-2.5 3.5 3.5M12.5 7.5h.01',
  board: 'M3.5 4h5.5v5H3.5zM11 4h5.5v5H11zM3.5 11.5H9v5H3.5zM11 11.5h5.5v5H11z',
  fullScreen: 'M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4',
  center: 'M4 10h12M7 5h6M7 15h6',
  list: 'M3.5 4h13l-5 6.5V16l-3-1.5v-4z',
  menu: 'M3.5 6h13M3.5 10h13M3.5 14h13',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, filled = false }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" fill={filled ? 'currentColor' : 'none'}>
      <path d={PATHS[name]} />
    </svg>
  );
}
