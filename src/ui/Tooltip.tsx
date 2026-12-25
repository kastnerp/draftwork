import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Shows the `data-tip` text of whatever element is hovered or focused by keyboard. One host for the
 * whole app, so a tooltip is never clipped by a scrolling panel. Mounted once by App.
 */
export function TooltipHost() {
  const [tip, setTip] = useState<{ text: string; at: DOMRect } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    const hide = () => {
      clearTimeout(timer);
      setTip(null);
    };
    const show = (event: Event, delay: number) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
      hide();
      if (!target?.dataset.tip) return;
      timer = window.setTimeout(() => {
        if (target.isConnected) setTip({ text: target.dataset.tip!, at: target.getBoundingClientRect() });
      }, delay);
    };
    const over = (e: Event) => show(e, 400);
    const focus = (e: Event) => (e.target as Element).matches(':focus-visible') && show(e, 0);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide);
    document.addEventListener('keydown', key);
    document.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('keydown', key);
      document.removeEventListener('scroll', hide, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip) return;
    const el = bubble.current!;
    // Above modal dialogs, which only the top layer can be.
    el.showPopover();
    const { offsetWidth: w, offsetHeight: h } = el;
    const below = tip.at.bottom + 6 + h <= innerHeight;
    el.style.left = `${Math.max(6, Math.min(tip.at.left + tip.at.width / 2 - w / 2, innerWidth - w - 6))}px`;
    el.style.top = `${below ? tip.at.bottom + 6 : tip.at.top - h - 6}px`;
  }, [tip]);

  // The label is already the accessible name, so the bubble is hidden from screen readers.
  return tip && (
    <div ref={bubble} className="tooltip" popover="manual" aria-hidden="true">
      {tip.text}
    </div>
  );
}
