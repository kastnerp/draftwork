import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion';
import { Icon } from '../../ui';
import { matchBlockTypes, type BlockType } from './blocks';

const optionId = (index: number) => `slash-option-${index}`;

interface SlashListProps {
  items: BlockType[];
  active: number;
  onPick: (item: BlockType) => void;
}

function SlashList({ items, active, onPick }: SlashListProps) {
  if (!items.length) return null;
  return (
    <div id="slash-menu" className="menu slash-menu" role="listbox" aria-label="Block type">
      {items.map((item, i) => (
        <button
          key={item.label}
          id={optionId(i)}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={i === active}
          // Focus stays in the text.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(item)}
        >
          <span className="menu-mark">
            <Icon name={item.icon} size={16} />
          </span>
          {item.label}
        </button>
      ))}
    </div>
  );
}

function slashRenderer() {
  let props: SuggestionProps<BlockType>;
  let list: ReactRenderer<unknown, SlashListProps> | null = null;
  let unmount: (() => void) | undefined;
  let active = 0;

  const state = (): SlashListProps => ({ items: props.items, active, onPick: props.command });

  /** The cursor never leaves the text, so the text field has to say which option is current. */
  function announce(open: boolean) {
    const { dom } = props.editor.view;
    if (open && props.items.length) {
      dom.setAttribute('aria-controls', 'slash-menu');
      dom.setAttribute('aria-activedescendant', optionId(active));
    } else {
      dom.removeAttribute('aria-controls');
      dom.removeAttribute('aria-activedescendant');
    }
  }

  function show() {
    list?.updateProps(state());
    announce(true);
  }

  return {
    onStart(next: SuggestionProps<BlockType>) {
      props = next;
      active = 0;
      list = new ReactRenderer(SlashList, { props: state(), editor: next.editor, className: 'slash-anchor' });
      unmount = next.mount(list.element);
    },
    onUpdate(next: SuggestionProps<BlockType>) {
      if (next.query !== props.query) active = 0;
      props = next;
      show();
    },
    onKeyDown({ event }: { event: KeyboardEvent }) {
      const { length } = props.items;
      if (!length || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
      if (event.key === 'Enter' || event.key === 'Tab') props.command(props.items[active]);
      else if (event.key === 'ArrowDown') active = (active + 1) % length;
      else if (event.key === 'ArrowUp') active = (active + length - 1) % length;
      else return false;
      if (event.key.startsWith('Arrow')) show();
      return true;
    },
    onExit() {
      announce(false);
      unmount?.();
      list?.destroy();
      list = null;
    },
  };
}

/** Typing "/" at the start of a block offers the block types. */
export const SlashMenu = Extension.create({
  name: 'slashMenu',
  addProseMirrorPlugins() {
    return [
      Suggestion<BlockType>({
        editor: this.editor,
        pluginKey: new PluginKey('slashMenu'),
        char: '/',
        startOfLine: true,
        floatingUi: { strategy: 'fixed' },
        allow: ({ state, range }) => {
          const { parent, parentOffset } = state.doc.resolve(range.from);
          return parentOffset === 0 && parent.type.name !== 'outlineTopic';
        },
        items: ({ query }) => matchBlockTypes(query),
        command: ({ editor, range, props }) => void props.set(editor.chain().focus().deleteRange(range)).run(),
        render: slashRenderer,
      }),
    ];
  },
});
