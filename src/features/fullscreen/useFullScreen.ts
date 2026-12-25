import type { EditorView } from '@tiptap/pm/view';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isDialogOpen } from '../../ui';
import './fullscreen.css';

const KEY = 'draftwork:centre-line';

/** Scrolls so that the cursor is halfway down. */
function centreCursor(view: EditorView) {
  const scroller = view.dom.closest('.sheet-text');
  if (!scroller) return;
  const { top, bottom } = view.coordsAtPos(view.state.selection.head);
  const box = scroller.getBoundingClientRect();
  scroller.scrollTop += (top + bottom) / 2 - (box.top + box.height / 2);
}

/** Only the text, on the whole screen where the browser allows it. iPhones do not, and still get the plain page. */
export function useFullScreen(getView: () => EditorView, on: boolean, leave: () => void) {
  const [centred, setCentred] = useState(() => localStorage.getItem(KEY) === 'yes');
  const active = useRef(false);

  useLayoutEffect(() => {
    const wasActive = active.current;
    active.current = on && centred;
    const view = getView();
    // The room above and below the text has just changed. After a click on a button the text does not have the focus.
    if (active.current) centreCursor(view);
    else if (wasActive || view.hasFocus()) {
      const scroll = () => void (view.isDestroyed || view.dispatch(view.state.tr.scrollIntoView()));
      scroll();
      // The browser gives the window its old size only after this.
      window.addEventListener('resize', scroll);
      const timer = setTimeout(() => window.removeEventListener('resize', scroll), 2000);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('resize', scroll);
      };
    }
  }, [getView, on, centred]);

  useEffect(() => {
    if (!on) return;
    let left = false;
    const exit = () => document.fullscreenElement && void document.exitFullscreen().catch(() => {});
    document.documentElement.requestFullscreen?.().then(
      () => left && exit(),
      // Refused, for example inside a frame. The page is still cleared of everything else.
      () => {},
    );
    // On a phone this would open the keyboard just to read.
    if (!matchMedia('(max-width: 820px)').matches) getView().focus();
    const onChange = () => !document.fullscreenElement && leave();
    // The browser keeps Esc for itself while it is in full screen. This is for when it is not.
    const onKeyDown = (event: KeyboardEvent) => {
      const elsewhere = isDialogOpen() || document.querySelector('.slash-menu') || (event.target as Element).closest('.menu, input, textarea');
      if (event.key === 'Escape' && !elsewhere) leave();
    };
    const onResize = () => active.current && centreCursor(getView());
    document.addEventListener('fullscreenchange', onChange);
    // Before the slash menu sees the key, which closes it.
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      left = true;
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      exit();
    };
  }, [getView, leave, on]);

  return {
    centred,
    setCentred(next: boolean) {
      localStorage.setItem(KEY, next ? 'yes' : 'no');
      setCentred(next);
    },
    /** For the editor: true when this has done the scrolling. */
    scrollToCursor(view: EditorView) {
      if (active.current) centreCursor(view);
      return active.current;
    },
  };
}
