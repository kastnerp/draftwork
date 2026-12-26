import { useState, type ChangeEvent } from 'react';

/**
 * Props for a text input over a stored value, which it saves on every key. What is typed wins until
 * the input is left, because the store answers too late for fast typing; otherwise it follows the store.
 */
export function useDraft(stored: string, save: (value: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  return {
    value: draft ?? stored,
    onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
      setDraft(event.target.value);
      save(event.target.value);
    },
    onBlur: () => setDraft(null),
  };
}
