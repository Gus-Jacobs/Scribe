import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';

// Fast, centralized replacement for the browser's slow native `title` tooltip
// (~500ms). Reads the `title` of any hovered element, suppresses the native
// bubble by stashing the attribute, and shows a custom one after ~250ms.
// The first line is the name (with its shortcut); further lines are help text.
const FastTooltip = () => {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; above: number } | null>(null);
  const [offset, setOffset] = useState<{ left: number; top: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const stash = useRef<{ el: HTMLElement; title: string } | null>(null);

  useEffect(() => {
    const findTitled = (start: EventTarget | null): HTMLElement | null => {
      let el = start as HTMLElement | null;
      while (el && el !== document.body) {
        if (el.getAttribute && el.getAttribute('title')) return el;
        el = el.parentElement;
      }
      return null;
    };
    const clear = () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      if (stash.current) {
        stash.current.el.setAttribute('title', stash.current.title);
        stash.current = null;
      }
      setTip(null);
    };
    const onOver = (e: MouseEvent) => {
      const el = findTitled(e.target);
      if (!el || el.closest('[contenteditable="true"]')) return;
      const title = el.getAttribute('title');
      if (!title) return;
      if (stash.current && stash.current.el !== el) clear();
      stash.current = { el, title };
      el.removeAttribute('title'); // suppress the native tooltip
      if (timer.current) window.clearTimeout(timer.current);
      const rect = el.getBoundingClientRect();
      timer.current = window.setTimeout(() => {
        setTip({ text: title, x: rect.left + rect.width / 2, y: rect.bottom + 6, above: rect.top - 6 });
      }, 250);
    };
    const onOut = (e: MouseEvent) => {
      if (stash.current && !stash.current.el.contains(e.relatedTarget as globalThis.Node | null)) clear();
    };
    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('mouseout', onOut, true);
    document.addEventListener('mousedown', clear, true);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('mouseover', onOver, true);
      document.removeEventListener('mouseout', onOut, true);
      document.removeEventListener('mousedown', clear, true);
      window.removeEventListener('blur', clear);
      clear();
    };
  }, []);

  // Keep the bubble on screen.
  useLayoutEffect(() => {
    if (!tip || !boxRef.current) {
      setOffset(null);
      return;
    }
    const w = boxRef.current.offsetWidth;
    const h = boxRef.current.offsetHeight;
    const left = Math.max(6, Math.min(tip.x - w / 2, window.innerWidth - w - 6));
    const top = tip.y + h > window.innerHeight - 6 ? tip.above - h : tip.y;
    setOffset({ left, top });
  }, [tip]);

  if (!tip) return null;
  const [first, ...rest] = tip.text.split('\n');
  return ReactDOM.createPortal(
    <div
      ref={boxRef}
      role="tooltip"
      className="fixed z-[70] px-2.5 py-1.5 text-xs rounded-md bg-gray-900 text-white shadow-lg pointer-events-none max-w-[280px]"
      style={{ left: offset?.left ?? -9999, top: offset?.top ?? -9999 }}
    >
      <div className="font-medium whitespace-nowrap">{first}</div>
      {rest.length > 0 && <div className="mt-0.5 text-gray-300 leading-snug">{rest.join('\n')}</div>}
    </div>,
    document.body
  );
};

export default FastTooltip;
