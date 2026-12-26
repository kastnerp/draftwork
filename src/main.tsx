import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Before the app, whose components bring their own styles and build on these.
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/shell.css';
import './styles/document.css';
import { App } from './app/App';
import { sweepImages } from './db/images';
import { toast } from './ui';

// A failed database write in an event handler has no other place to show up.
window.addEventListener('unhandledrejection', (event) => {
  toast(`Something went wrong: ${event.reason?.message ?? event.reason}`, { tone: 'error' });
});

// Asks the browser not to clear the essays when disk space runs low.
void navigator.storage?.persist?.();

// Pictures that were taken out of the text, unless another tab is open: there it may still be undone.
void navigator.locks
  ?.request('draftwork:tab', { ifAvailable: true }, (lock) => lock && sweepImages())
  .finally(() => navigator.locks.request('draftwork:tab', { mode: 'shared' }, () => new Promise(() => {})));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
