import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu, type BubbleMenuProps } from '@tiptap/react/menus';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { MOD } from '../../app/ShortcutsDialog';
import { normalizeLink } from '../../core/links';
import { Button, Icon, IconButton, Menu } from '../../ui';
import { useWorkspace } from '../../workspace/context';
import { activeBlockType, BLOCK_TYPES } from './blocks';

const TOOLBAR = 'textToolbar';
const shouldShow: BubbleMenuProps['shouldShow'] = ({ view, element, state: { selection, doc } }) =>
  (view.hasFocus() || element.contains(document.activeElement)) &&
  selection.$from.parent.type.name !== 'outlineTopic' &&
  doc.textBetween(selection.from, selection.to).trim() !== '';

const read = (editor: Editor) => ({
  bold: editor.isActive('bold'),
  italic: editor.isActive('italic'),
  underline: editor.isActive('underline'),
  href: editor.getAttributes('link').href as string | undefined,
  block: activeBlockType(editor)?.label,
});

/** `linking` shows the link field in place of the buttons. */
export function BubbleToolbar({ linking, setLinking }: { linking: boolean; setLinking: (on: boolean) => void }) {
  const { editor } = useWorkspace();
  const active = useEditorState({ editor, selector: (s) => read(s.editor) });
  const form = useRef<HTMLFormElement>(null);
  const focusField = () => form.current?.querySelector('input')?.focus();

  // The link shortcut can come before the toolbar is on screen; only then can its field take the focus.
  const options = useMemo(() => ({ onShow: focusField, onHide: () => setLinking(false) }), [setLinking]);
  useEffect(focusField, [linking]);

  return (
    <BubbleMenu editor={editor} pluginKey={TOOLBAR} shouldShow={shouldShow} options={options} className="bubble" role="group" aria-label="Format text">
      {linking ? (
        <LinkForm ref={form} href={active.href} onDone={() => setLinking(false)} />
      ) : (
        <>
          <Menu
            label="Block type"
            items={BLOCK_TYPES.map((type) => ({
              label: type.label,
              icon: type.icon,
              checked: type.label === active.block,
              onSelect: () => type.set(editor.chain().focus()).run(),
            }))}
          >
            {active.block}
            <Icon name="chevronDown" size={14} />
          </Menu>
          <IconButton icon="bold" label="Bold" shortcut={`${MOD}+B`} pressed={active.bold} onClick={() => editor.chain().focus().toggleBold().run()} />
          <IconButton icon="italic" label="Italic" shortcut={`${MOD}+I`} pressed={active.italic} onClick={() => editor.chain().focus().toggleItalic().run()} />
          <IconButton icon="underline" label="Underline" shortcut={`${MOD}+U`} pressed={active.underline} onClick={() => editor.chain().focus().toggleUnderline().run()} />
          <IconButton icon="link" label="Link" shortcut={`${MOD}+K`} pressed={!!active.href} onClick={() => setLinking(true)} />
        </>
      )}
    </BubbleMenu>
  );
}

function LinkForm({ ref, href, onDone }: { ref: React.Ref<HTMLFormElement>; href?: string; onDone: () => void }) {
  const { editor } = useWorkspace();
  const [wrong, setWrong] = useState(false);
  // The message makes the toolbar taller. It must grow away from the selected text, not over it.
  useEffect(() => editor.view.dispatch(editor.state.tr.setMeta(TOOLBAR, 'updatePosition')), [editor, wrong]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const link = normalizeLink(new FormData(event.currentTarget).get('href') as string);
    if (!link) return setWrong(true);
    editor.chain().focus().extendMarkRange('link').setLink({ href: link }).run();
    onDone();
  }

  return (
    <form
      ref={ref}
      className="bubble-link"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        onDone();
        editor.commands.focus();
      }}
    >
      <input
        className="input"
        name="href"
        aria-label="Link address"
        aria-invalid={wrong}
        aria-describedby={wrong ? 'bubble-link-error' : undefined}
        placeholder="Web or email address"
        defaultValue={href}
        onChange={() => setWrong(false)}
      />
      <Button type="submit" variant="primary">
        {href ? 'Change' : 'Add link'}
      </Button>
      {href && (
        <IconButton
          icon="trash"
          label="Remove link"
          onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            onDone();
          }}
        />
      )}
      {wrong && (
        <p id="bubble-link-error" role="alert">
          Enter an address such as example.com or name@example.com.
        </p>
      )}
    </form>
  );
}
