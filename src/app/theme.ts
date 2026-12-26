import { useSyncExternalStore } from 'react';
import type { MenuItem } from '../ui';

type Theme = 'system' | 'light' | 'dark';
const NAMES: Record<Theme, string> = { system: 'Theme: same as system', light: 'Theme: light', dark: 'Theme: dark' };
const KEY = 'draftwork:theme';
const listeners = new Set<() => void>();

function stored(): Theme {
  const value = localStorage.getItem(KEY);
  return value === 'light' || value === 'dark' ? value : 'system';
}

function apply(): void {
  const theme = stored();
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  listeners.forEach((notify) => notify());
}

function setTheme(theme: Theme): void {
  localStorage.setItem(KEY, theme);
  apply();
}

apply();
window.addEventListener('storage', (e) => e.key === KEY && apply());

export function useThemeItems(): MenuItem[] {
  const now = useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, stored);
  return (Object.keys(NAMES) as Theme[]).map((theme) => ({ label: NAMES[theme], checked: theme === now, onSelect: () => setTheme(theme) }));
}
