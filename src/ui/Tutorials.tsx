import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { Lightbulb } from 'lucide-react';
import { compareVersions, FIRST_TIPS_VERSION, Tutorial, TUTORIALS } from '../data/tutorials';
import { Popover, usePopover } from './controls';

const SEEN_KEY = 'scribe.tutorials.seen';

const readSeen = (): Set<string> => {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {
    /* fall through to the default */
  }
  // First run with tips: features that predate tips count as already seen.
  const seen = new Set(TUTORIALS.filter(t => compareVersions(t.since, FIRST_TIPS_VERSION) < 0).map(t => t.id));
  writeSeen(seen);
  return seen;
};

const writeSeen = (seen: Set<string>) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen)));
  } catch {
    /* storage unavailable */
  }
};

export const findTourTarget = (target: string): HTMLElement | null => {
  const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
};

export const useTutorials = () => {
  const [seen, setSeen] = useState<Set<string>>(readSeen);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SEEN_KEY) setSeen(readSeen());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const markSeen = useCallback((id: string) => {
    setSeen(prev => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      writeSeen(next);
      return next;
    });
  }, []);

  const markAllSeen = useCallback(() => {
    const next = new Set(TUTORIALS.map(t => t.id));
    writeSeen(next);
    setSeen(next);
  }, []);

  const resetAll = useCallback(() => {
    const next = new Set<string>();
    writeSeen(next);
    setSeen(next);
  }, []);

  const unseen = TUTORIALS.filter(t => !seen.has(t.id));
  return { seen, unseen, markSeen, markAllSeen, resetAll };
};

/** A tip bubble pointing at a control, with a pulsing ring around it. */
export const CoachMark = ({
  tutorial,
  onGotIt,
  onHideAll,
}: {
  tutorial: Tutorial;
  onGotIt: () => void;
  onHideAll: () => void;
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; arrowLeft: number; below: boolean } | null>(null);

  useLayoutEffect(() => {
    let target: HTMLElement | null = null;
    const place = () => {
      const el = findTourTarget(tutorial.target);
      if (el !== target) {
        target?.classList.remove('scribe-tour-target');
        target = el;
        target?.classList.add('scribe-tour-target');
      }
      if (!el || !boxRef.current) {
        setPos(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const w = boxRef.current.offsetWidth;
      const h = boxRef.current.offsetHeight;
      const below = r.bottom + 12 + h < window.innerHeight - 8;
      const center = r.left + r.width / 2;
      const left = Math.max(8, Math.min(center - w / 2, window.innerWidth - w - 8));
      const top = below ? r.bottom + 12 : r.top - h - 12;
      setPos(p =>
        p && p.top === top && p.left === left && p.below === below ? p : { top, left, below, arrowLeft: Math.max(14, Math.min(w - 14, center - left)) }
      );
    };
    place();
    const id = window.setInterval(place, 250);
    window.addEventListener('resize', place);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('resize', place);
      target?.classList.remove('scribe-tour-target');
    };
  }, [tutorial]);

  return ReactDOM.createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label={tutorial.title}
      className="fixed z-[62] w-[300px] rounded-xl shadow-2xl bg-blue-600 text-white p-4 animate-[fadeIn_160ms_ease-out] print:hidden"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      onMouseDown={e => e.preventDefault()}
    >
      {pos && (
        <span
          className="absolute w-3 h-3 bg-blue-600 rotate-45"
          style={{ left: pos.arrowLeft - 6, ...(pos.below ? { top: -6 } : { bottom: -6 }) }}
        />
      )}
      <div className="flex items-center gap-2 mb-1">
        <Lightbulb className="w-4 h-4 shrink-0" />
        <span className="font-semibold">{tutorial.title}</span>
      </div>
      <p className="text-sm leading-snug text-blue-50">{tutorial.body}</p>
      <div className="flex items-center justify-between mt-3">
        <button className="text-xs text-blue-100 hover:text-white underline-offset-2 hover:underline" onClick={onHideAll}>
          Turn off tips
        </button>
        <button className="px-3 py-1.5 rounded-md bg-white text-blue-700 text-sm font-semibold hover:bg-blue-50" onClick={onGotIt}>
          Got it
        </button>
      </div>
    </div>,
    document.body
  );
};

/** The lightbulb: lists every tip; a dot shows how many are new. */
export const TutorialsMenu = ({
  seen,
  onStart,
  onShowWhatsNew,
  onShowShortcuts,
}: {
  seen: Set<string>;
  onStart: (t: Tutorial) => void;
  onShowWhatsNew: () => void;
  onShowShortcuts: () => void;
}) => {
  const { open, setOpen, anchorRef } = usePopover();
  const unseenCount = TUTORIALS.filter(t => !seen.has(t.id)).length;
  return (
    <>
      <button
        ref={anchorRef}
        data-tour="tutorials"
        title={unseenCount > 0 ? `Tutorials\n${unseenCount} new ${unseenCount === 1 ? 'tip' : 'tips'}` : 'Tutorials\nReplay any tip'}
        aria-label="Tutorials"
        className={`relative w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 ${open ? 'bg-black/10 dark:bg-white/15' : ''}`}
        onMouseDown={e => {
          e.preventDefault();
          setOpen(o => !o);
        }}
      >
        <Lightbulb className="w-[18px] h-[18px]" />
        {unseenCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] leading-4 text-center font-semibold">
            {unseenCount}
          </span>
        )}
      </button>
      <Popover anchor={anchorRef} open={open} onClose={() => setOpen(false)} align="right">
        <div className="w-80 max-h-[70vh] overflow-y-auto">
          <div className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider opacity-60">Tutorials</div>
          {TUTORIALS.map(t => (
            <button
              key={t.id}
              className="w-full text-left px-3 py-1.5 hover:bg-blue-500/10 flex items-start gap-2"
              onMouseDown={e => {
                e.preventDefault();
                setOpen(false);
                onStart(t);
              }}
            >
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${seen.has(t.id) ? 'bg-transparent' : 'bg-blue-600'}`} />
              <span className="min-w-0">
                <span className="block text-sm">{t.title}</span>
                <span className="block text-[11px] opacity-60 truncate">{t.body}</span>
              </span>
            </button>
          ))}
          <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
          <button
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-blue-500/10"
            onMouseDown={e => {
              e.preventDefault();
              setOpen(false);
              onShowWhatsNew();
            }}
          >
            What’s new in this version
          </button>
          <button
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-blue-500/10"
            onMouseDown={e => {
              e.preventDefault();
              setOpen(false);
              onShowShortcuts();
            }}
          >
            Keyboard shortcuts <span className="opacity-50 text-xs">Ctrl+/</span>
          </button>
        </div>
      </Popover>
    </>
  );
};
