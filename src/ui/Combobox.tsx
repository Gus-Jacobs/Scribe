import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Popover } from './controls';

/**
 * A text box with a dropdown list: shows the current value (font or size at
 * the caret), lets you type a value, and applies a choice every time you
 * pick it — even if it's the same as before.
 */
const Combobox = ({
  value,
  placeholder,
  options,
  onCommit,
  width,
  label,
  tour,
  renderOption,
  sections,
  numeric,
  hint,
}: {
  value: string;
  placeholder?: string;
  options: string[];
  onCommit: (value: string) => void;
  width: number;
  label: string;
  tour?: string;
  renderOption?: (option: string) => React.ReactNode;
  /** Optional headed groups shown before `options` (e.g. popular fonts). */
  sections?: { title: string; options: string[] }[];
  numeric?: boolean;
  hint?: string;
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filter = draft?.trim().toLowerCase() ?? '';
  const filtered = useMemo(
    () => (filter && !numeric ? options.filter(o => o.toLowerCase().includes(filter)) : options),
    [filter, options, numeric]
  );
  const showSections = !filter && sections && sections.length > 0;
  const flat = useMemo(
    () => (showSections ? [...sections!.flatMap(s => s.options), ...filtered] : filtered),
    [showSections, sections, filtered]
  );

  useEffect(() => {
    if (!open) return;
    // Start the list at the current value.
    const i = flat.findIndex(o => o.toLowerCase() === value.toLowerCase());
    setActive(i >= 0 ? i : 0);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const commit = (v: string) => {
    const trimmed = v.trim();
    setDraft(null);
    setOpen(false);
    if (trimmed) onCommit(trimmed);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(flat.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && draft === null && flat[active]) commit(flat[active]);
      else if (draft !== null) {
        const exact = options.find(o => o.toLowerCase() === draft.trim().toLowerCase());
        commit(exact ?? (numeric ? draft : flat[active] ?? draft));
      } else commit(value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setDraft(null);
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  let index = -1;
  const option = (o: string, key: string) => {
    index += 1;
    const i = index;
    const selected = o.toLowerCase() === value.toLowerCase();
    return (
      <button
        key={key}
        data-index={i}
        type="button"
        className={`w-full text-left px-3 py-1 text-sm truncate ${i === active ? 'bg-blue-500/15' : ''} ${selected ? 'font-semibold' : ''}`}
        onMouseEnter={() => setActive(i)}
        onMouseDown={e => {
          e.preventDefault();
          commit(o);
        }}
      >
        {renderOption ? renderOption(o) : o}
      </button>
    );
  };

  return (
    <div
      ref={anchorRef}
      data-tour={tour}
      title={hint ? `${label}\n${hint}` : label}
      className="h-8 flex items-center rounded-md border border-black/15 dark:border-white/20 bg-white/80 dark:bg-gray-900/40 focus-within:ring-2 focus-within:ring-blue-500"
      style={{ width }}
    >
      <input
        ref={inputRef}
        aria-label={label}
        className="flex-1 min-w-0 h-full bg-transparent px-2 text-sm outline-none text-gray-900 dark:text-gray-100"
        value={draft ?? value}
        placeholder={placeholder}
        inputMode={numeric ? 'decimal' : undefined}
        onFocus={e => {
          e.target.select();
        }}
        onChange={e => {
          setDraft(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          window.setTimeout(() => {
            setDraft(null);
            setOpen(false);
          }, 120);
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Show ${label.toLowerCase()} list`}
        className="h-full px-1 opacity-60 hover:opacity-100 text-gray-900 dark:text-gray-100"
        onMouseDown={e => {
          e.preventDefault();
          setOpen(o => !o);
        }}
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <Popover anchor={anchorRef} open={open} onClose={() => setOpen(false)}>
        <div ref={listRef} className="max-h-80 overflow-y-auto" style={{ width: Math.max(width, numeric ? width : 240) }}>
          {showSections &&
            sections!.map(section => (
              <div key={section.title}>
                <div className="px-3 pt-1.5 pb-0.5 text-[10px] uppercase tracking-wider opacity-50">{section.title}</div>
                {section.options.map(o => option(o, `${section.title}-${o}`))}
              </div>
            ))}
          {showSections && <div className="px-3 pt-1.5 pb-0.5 text-[10px] uppercase tracking-wider opacity-50">All fonts</div>}
          {filtered.map(o => option(o, `all-${o}`))}
          {filtered.length === 0 && <div className="px-3 py-2 text-sm opacity-60">No matches</div>}
        </div>
      </Popover>
    </div>
  );
};

export default Combobox;
