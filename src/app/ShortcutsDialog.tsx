import { useEffect, useState } from 'react';
import { Dialog } from '../ui';

export const MOD = /Mac|iP(hone|ad)/.test(navigator.platform) ? 'Cmd' : 'Ctrl';

const GROUPS: [string, [string, string][]][] = [
  [
    'Anywhere in an essay',
    [
      ['Ctrl+Alt+L', 'Outline'],
      ['Ctrl+Alt+P', 'Produce'],
      ['Ctrl+Alt+W', 'Rewrite'],
      ['Ctrl+Alt+R', 'Reorder'],
      ['Ctrl+Alt+E', 'Go to the text'],
      ['Ctrl+Alt+F', 'Full screen, only the text'],
      [`${MOD}+Alt+O`, 'New outline topic'],
      ['Alt+Shift+L', 'Save the sentence for later'],
      ['Alt+Shift+N', 'Add a note to the sentence'],
      ['Alt+Shift+M', 'Mark the sentence for review'],
      [`${MOD}+Z`, 'Undo'],
      [`${MOD}+Shift+Z`, 'Redo'],
      ['Esc', 'Close the panel on the right, from inside it'],
    ],
  ],
  [
    'In the text',
    [
      ['/', 'Block type, at the start of a paragraph'],
      [`${MOD}+B`, 'Bold'],
      [`${MOD}+I`, 'Italic'],
      [`${MOD}+U`, 'Underline'],
      [`${MOD}+K`, 'Link'],
      [`${MOD}+F`, 'Find and replace'],
    ],
  ],
  [
    'In Rewrite',
    [
      ['Enter', 'New variant'],
      ['Alt+Enter', 'Choose this variant'],
      [`${MOD}+Enter`, 'Next sentence'],
      [`${MOD}+Shift+Enter`, 'Previous sentence'],
    ],
  ],
  [
    'In Outline and Reorder',
    [
      [`${MOD}+click or ${MOD}+Enter`, 'Add to the selection'],
      ['Shift+click or Shift+Enter', 'Select everything in between'],
      ['Space', 'Pick up or drop, on a drag handle'],
      ['Arrow keys', 'Choose the place while dragging'],
      ['Esc', 'Clear the selection or cancel a drag'],
    ],
  ],
];

let show: ((open: boolean) => void) | null = null;
export const openShortcuts = () => show?.(true);

/** Mounted once by App. */
export function ShortcutsHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    show = setOpen;
    return () => void (show = null);
  }, []);

  if (!open) return null;
  return (
    <Dialog title="Keyboard shortcuts" onClose={() => setOpen(false)} wide>
      <div className="shortcuts">
        {GROUPS.map(([title, rows]) => (
          <section key={title}>
            <h3>{title}</h3>
            <dl>
              {rows.map(([keys, action]) => (
                <div key={action}>
                  <dt>{action}</dt>
                  <dd>
                    {keys.split('+').map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
