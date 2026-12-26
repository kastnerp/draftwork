import { useSyncExternalStore } from 'react';
import { Button, IconButton } from './Button';

interface ToastOptions {
  tone?: 'info' | 'error';
  action?: { label: string; onSelect: () => void };
}
interface Toast extends ToastOptions {
  id: number;
  message: string;
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: Toast[]): void {
  toasts = next;
  listeners.forEach((notify) => notify());
}

const dismiss = (id: number) => set(toasts.filter((t) => t.id !== id));

/** A short message at the bottom. Errors stay until dismissed. */
export function toast(message: string, options: ToastOptions = {}): void {
  const id = nextId++;
  set([...toasts.slice(-2), { id, message, ...options }]);
  if (options.tone !== 'error') setTimeout(() => dismiss(id), options.action ? 9000 : 5000);
}

/** Mounted once by App. */
export function ToastHost() {
  const shown = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => toasts,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {shown.map(({ id, message, tone, action }) => (
        <div key={id} className={tone === 'error' ? 'toast is-error' : 'toast'} role={tone === 'error' ? 'alert' : undefined}>
          <span>{message}</span>
          {action && (
            <Button
              variant="quiet"
              onClick={() => {
                dismiss(id);
                action.onSelect();
              }}
            >
              {action.label}
            </Button>
          )}
          <IconButton icon="close" label="Dismiss" onClick={() => dismiss(id)} />
        </div>
      ))}
    </div>
  );
}
