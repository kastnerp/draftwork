import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button, IconButton } from './Button';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Buttons at the bottom right. */
  footer?: ReactNode;
  wide?: boolean;
}

/** For key handlers on the window or document: nothing behind a dialog may react to its keys. */
export const isDialogOpen = () => document.querySelector('dialog[open], [role="dialog"]') !== null;

/** A modal. The first field gets the focus, or else the first button of the footer. Render it only while it is open; Esc, the close button and the backdrop call `onClose`. */
export function Dialog({ title, onClose, children, footer, wide }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    // Without this the browser picks the close button, and the first space typed closes the dialog.
    const first = dialog.querySelector<HTMLElement>('.dialog-content :is(input, select, textarea)') ?? dialog.querySelector<HTMLElement>('footer button');
    first?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={wide ? 'dialog is-wide' : 'dialog'}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="dialog-body">
        <header>
          <h2 id={heading}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <div className="dialog-content">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}

interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  /** A second way to go ahead, for example "Move essays to trash". */
  otherLabel?: string;
  danger?: boolean;
}

type Answer = 'confirm' | 'other' | null;
let ask: ((options: ConfirmOptions, answer: (value: Answer) => void) => void) | null = null;

/** Asks before something that cannot be undone. Null when cancelled. */
export function choose(options: ConfirmOptions): Promise<Answer> {
  return new Promise((resolve) => (ask ? ask(options, resolve) : resolve(null)));
}

export const confirm = async (options: Omit<ConfirmOptions, 'otherLabel'>): Promise<boolean> =>
  (await choose(options)) === 'confirm';

/** Mounted once by App. */
export function ConfirmHost() {
  const [open, setOpen] = useState<{ options: ConfirmOptions; answer: (value: Answer) => void } | null>(null);

  useEffect(() => {
    ask = (options, answer) =>
      setOpen((before) => {
        before?.answer(null);
        return { options, answer };
      });
    return () => void (ask = null);
  }, []);

  if (!open) return null;
  const { title, body, confirmLabel, otherLabel, danger } = open.options;
  const close = (value: Answer) => {
    // Gone before the answer, so whoever asked can move the focus.
    flushSync(() => setOpen(null));
    open.answer(value);
  };
  return (
    <Dialog
      title={title}
      onClose={() => close(null)}
      footer={
        <>
          <Button onClick={() => close(null)}>Cancel</Button>
          {otherLabel && <Button onClick={() => close('other')}>{otherLabel}</Button>}
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => close('confirm')}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body && <p>{body}</p>}
    </Dialog>
  );
}
