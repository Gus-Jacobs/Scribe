import React, { useEffect, useRef, useState } from 'react';
import { Range, Transforms } from 'slate';
import { ReactEditor, useSlateStatic } from 'slate-react';
import { ChevronDown, ChevronUp, X, Replace } from 'lucide-react';
import { findMatches, replaceAll, replaceMatch, SearchOptions } from '../editor/search';
import { toast } from './toast';

export interface FindState {
  query: string;
  matches: Range[];
  current: number;
}

/**
 * Find & replace bar (top-right of the page). Highlights every match live,
 * shows "3 of 12", and never interrupts with pop-ups.
 */
const FindBar = ({
  open,
  showReplace,
  focusToken,
  onClose,
  onToggleReplace,
  onChange,
  revision,
}: {
  open: boolean;
  showReplace: boolean;
  /** Changes whenever Ctrl+F is pressed again, to refocus the box. */
  focusToken: number;
  onClose: () => void;
  onToggleReplace: () => void;
  onChange: (state: FindState) => void;
  /** Document revision: matches are recomputed when it changes. */
  revision: number;
}) => {
  const editor = useSlateStatic();
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [opts, setOpts] = useState<SearchOptions>({ matchCase: false, wholeWord: false });
  const [matches, setMatches] = useState<Range[]>([]);
  const [current, setCurrent] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  // Seed with the selected word when opened.
  useEffect(() => {
    if (!open) return;
    const sel = editor.selection;
    if (sel && !Range.isCollapsed(sel)) {
      try {
        const text = ReactEditor.toDOMRange(editor, sel).toString();
        if (text && !text.includes('\n') && text.length < 100) setQuery(text);
      } catch {
        /* selection not rendered */
      }
    }
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  }, [open, focusToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute matches when the query, options or document change.
  useEffect(() => {
    if (!open) {
      onChange({ query: '', matches: [], current: -1 });
      return;
    }
    const found = findMatches(editor, query, opts);
    setMatches(found);
    setCurrent(c => (found.length === 0 ? -1 : c < 0 ? 0 : Math.min(c, found.length - 1)));
  }, [open, query, opts, revision, editor]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) onChange({ query, matches, current });
  }, [open, query, matches, current]); // eslint-disable-line react-hooks/exhaustive-deps

  const reveal = (i: number) => {
    const m = matches[i];
    if (!m) return;
    try {
      const dom = ReactEditor.toDOMRange(editor, m);
      const rect = dom.getBoundingClientRect();
      const el = dom.startContainer.parentElement;
      if (rect.top < 120 || rect.bottom > window.innerHeight - 60) el?.scrollIntoView({ block: 'center' });
    } catch {
      /* not rendered */
    }
  };

  const go = (dir: 1 | -1) => {
    if (matches.length === 0) return;
    const next = (current + dir + matches.length) % matches.length;
    setCurrent(next);
    reveal(next);
  };

  useEffect(() => {
    if (open && current >= 0) reveal(current);
  }, [current, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const replaceOne = () => {
    const m = matches[current];
    if (!m) return;
    if (replaceMatch(editor, m, replacement)) {
      // Matches recompute from the revision bump; stay at the same index.
    }
  };

  const replaceEverything = () => {
    const n = replaceAll(editor, query, replacement, opts);
    toast(n === 0 ? 'No matches to replace.' : `Replaced ${n} ${n === 1 ? 'match' : 'matches'}.`, {
      type: n === 0 ? 'info' : 'success',
      duration: 2500,
    });
  };

  const close = () => {
    const m = matches[current];
    onClose();
    // Leave the caret on the current match, like other editors.
    if (m) {
      try {
        Transforms.select(editor, m);
        ReactEditor.focus(editor);
      } catch {
        /* stale */
      }
    } else {
      try {
        ReactEditor.focus(editor);
      } catch {
        /* not mounted */
      }
    }
  };

  if (!open) return null;

  const count = query ? (matches.length === 0 ? 'No results' : `${current + 1} of ${matches.length}`) : '';
  const field =
    'h-8 px-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500';
  const iconBtn = 'w-8 h-8 rounded-md flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30';
  const chip = (on: boolean) =>
    `h-7 px-2 rounded text-xs font-medium border ${on ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 dark:border-gray-600 hover:bg-black/5 dark:hover:bg-white/10'}`;

  return (
    <div
      className="absolute right-4 top-3 z-30 w-[400px] rounded-xl shadow-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 p-2.5 animate-[fadeIn_120ms_ease-out] print:hidden"
      role="search"
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="flex items-center gap-1.5">
        <button className={iconBtn} title={showReplace ? 'Hide replace' : 'Show replace (Ctrl+H)'} onClick={onToggleReplace}>
          {showReplace ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        <div className="relative flex-1">
          <input
            ref={inputRef}
            aria-label="Find"
            className={`${field} w-full pr-20`}
            placeholder="Find in document"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                go(e.shiftKey ? -1 : 1);
              }
            }}
          />
          <span
            className={`absolute right-2 top-1/2 -translate-y-1/2 text-xs pointer-events-none ${
              query && matches.length === 0 ? 'text-red-500' : 'opacity-60'
            }`}
            aria-live="polite"
          >
            {count}
          </span>
        </div>
        <button className={iconBtn} title="Previous match (Shift+Enter)" disabled={matches.length === 0} onClick={() => go(-1)}>
          <ChevronUp className="w-4 h-4" />
        </button>
        <button className={iconBtn} title="Next match (Enter)" disabled={matches.length === 0} onClick={() => go(1)}>
          <ChevronDown className="w-4 h-4" />
        </button>
        <button className={iconBtn} title="Close (Esc)" onClick={close}>
          <X className="w-4 h-4" />
        </button>
      </div>
      {showReplace && (
        <div className="flex items-center gap-1.5 mt-2 pl-[38px]">
          <input
            aria-label="Replace with"
            className={`${field} flex-1`}
            placeholder="Replace with"
            value={replacement}
            onChange={e => setReplacement(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.ctrlKey || e.metaKey) replaceEverything();
                else replaceOne();
              }
            }}
          />
          <button
            className="h-8 px-2.5 rounded-md text-sm border border-gray-300 dark:border-gray-600 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40"
            disabled={matches.length === 0}
            title="Replace this match (Enter)"
            onClick={replaceOne}
          >
            <Replace className="w-4 h-4" />
          </button>
          <button
            className="h-8 px-2.5 rounded-md text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
            disabled={matches.length === 0}
            title="Replace every match (Ctrl+Enter)"
            onClick={replaceEverything}
          >
            All
          </button>
        </div>
      )}
      <div className="flex items-center gap-1.5 mt-2 pl-[38px]">
        <button className={chip(opts.matchCase)} aria-pressed={opts.matchCase} title="Only find text with the same capital letters" onClick={() => setOpts(o => ({ ...o, matchCase: !o.matchCase }))}>
          Aa Match case
        </button>
        <button className={chip(opts.wholeWord)} aria-pressed={opts.wholeWord} title="Don't match inside longer words" onClick={() => setOpts(o => ({ ...o, wholeWord: !o.wholeWord }))}>
          Whole words
        </button>
      </div>
    </div>
  );
};

export default FindBar;
