import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type MenuItem =
  | {
      label: string;
      icon?: IconName;
      onSelect: () => void;
      danger?: boolean;
      disabled?: boolean;
      /** Makes the item a choice with a check mark. */
      checked?: boolean;
    }
  | 'separator';

interface MenuProps {
  /** Accessible name of the trigger. */
  label: string;
  items: MenuItem[];
  /** Trigger icon. Pass `children` for a trigger with text. */
  icon?: IconName;
  children?: ReactNode;
  className?: string;
}

export function Menu({ label, items, icon = 'more', children, className = '' }: MenuProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const entries = () => [...popup.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];

  /** Places and focuses at once: the toggle event comes a frame later, too late for either. */
  function show() {
    const menu = popup.current!;
    menu.showPopover();
    const at = trigger.current!.getBoundingClientRect();
    const below = at.bottom + 4 + menu.offsetHeight <= innerHeight;
    menu.style.left = `${Math.max(8, Math.min(at.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${below ? at.bottom + 4 : Math.max(8, at.top - menu.offsetHeight - 4)}px`;
    entries()[0]?.focus();
  }

  const isOpen = () => popup.current!.matches(':popover-open');

  function onKeyDown(event: KeyboardEvent) {
    const all = entries();
    const now = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: -1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      all.at(next % all.length)?.focus();
    } else if (event.key === 'Tab') popup.current!.hidePopover();
    // Drag and editor shortcuts around the menu must not see its keys.
    event.stopPropagation();
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`${children ? 'button button-quiet' : 'icon-button'} ${className}`}
        aria-label={children ? undefined : label}
        data-tip={children ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        // Tells the browser that a click here is not a click outside the open menu.
        popoverTarget={id}
        onClick={(e) => {
          e.preventDefault();
          if (isOpen()) popup.current!.hidePopover();
          else show();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' || isOpen()) return;
          e.preventDefault();
          show();
        }}
      >
        {children ?? <Icon name={icon} />}
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className="menu"
        onKeyDown={onKeyDown}
        onToggle={(event) => setOpen(event.newState === 'open')}
      >
        {items.map((item, i) =>
          item === 'separator' ? (
            <hr key={i} />
          ) : (
            <button
              key={i}
              type="button"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              tabIndex={-1}
              disabled={item.disabled}
              className={item.danger ? 'is-danger' : undefined}
              onClick={() => {
                popup.current!.hidePopover();
                item.onSelect();
              }}
            >
              <span className="menu-mark">
                {item.checked ? <Icon name="check" size={16} /> : item.icon && <Icon name={item.icon} size={16} />}
              </span>
              {item.label}
            </button>
          ),
        )}
      </div>
    </>
  );
}
