import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { ShortcutId, withShortcut } from '../data/shortcuts';

/**
 * Ribbon building blocks. Buttons act on mousedown with preventDefault so the
 * editor keeps its selection and focus while you click them.
 */

export const RibbonButton = ({
  label,
  shortcut,
  hint,
  icon,
  text,
  active,
  disabled,
  onAction,
  tour,
  className = '',
}: {
  label: string;
  shortcut?: ShortcutId;
  /** Extra plain-language help shown in the tooltip under the name. */
  hint?: string;
  icon?: React.ReactNode;
  /** A visible text label next to (or instead of) the icon. */
  text?: string;
  active?: boolean;
  disabled?: boolean;
  onAction: () => void;
  tour?: string;
  className?: string;
}) => (
  <button
    type="button"
    title={`${withShortcut(label, shortcut)}${hint ? `\n${hint}` : ''}`}
    aria-label={label}
    aria-pressed={active === undefined ? undefined : active}
    data-tour={tour}
    disabled={disabled}
    className={`h-8 min-w-[2rem] px-1.5 rounded-md flex items-center justify-center gap-1 text-sm transition-colors [&_svg]:w-[18px] [&_svg]:h-[18px] ${
      active ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300' : 'hover:bg-black/5 dark:hover:bg-white/10'
    } ${disabled ? 'opacity-40 cursor-default hover:bg-transparent' : ''} ${className}`}
    onMouseDown={event => {
      event.preventDefault();
      if (!disabled && event.button === 0) onAction();
    }}
    onKeyDown={event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!disabled) onAction();
      }
    }}
  >
    {icon}
    {text && <span className="whitespace-nowrap">{text}</span>}
  </button>
);

/** A labelled cluster of controls, like Word's ribbon groups. */
export const Group = ({ label, children, tour }: { label?: string; children: React.ReactNode; tour?: string }) => (
  <div className="flex flex-col items-center px-2 py-1" data-tour={tour}>
    <div className="flex items-center gap-0.5 min-h-[2.25rem]">{children}</div>
    {label && <div className="text-[10px] uppercase tracking-wider opacity-50 mt-0.5 select-none">{label}</div>}
  </div>
);

export const Divider = () => <div className="w-px self-stretch my-2 bg-black/10 dark:bg-white/10" />;

// --- Popover / dropdown menu ------------------------------------------------------

export const usePopover = () => {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  return { open, setOpen, anchorRef };
};

/** A floating panel anchored under a button; closes on outside click or Escape. */
export const Popover = ({
  anchor,
  open,
  onClose,
  children,
  align = 'left',
  className = '',
}: {
  anchor: React.RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const place = () => {
      const r = anchor.current!.getBoundingClientRect();
      const width = panelRef.current?.offsetWidth ?? 220;
      const height = panelRef.current?.offsetHeight ?? 0;
      let left = align === 'right' ? r.right - width : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      let top = r.bottom + 4;
      if (height && top + height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - height - 8);
      setPos({ top, left });
    };
    place();
    const id = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', place);
    };
  }, [open, anchor, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchor]);

  if (!open) return null;
  return ReactDOM.createPortal(
    <div
      ref={panelRef}
      className={`fixed z-[55] rounded-lg shadow-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 py-1 animate-[fadeIn_100ms_ease-out] ${className}`}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      onMouseDown={e => {
        // Keep editor focus unless the click lands in a text field.
        const tag = (e.target as HTMLElement).tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') e.preventDefault();
      }}
    >
      {children}
    </div>,
    document.body
  );
};

export interface MenuItem {
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  onSelect?: () => void;
  separator?: boolean;
}

export const MenuList = ({ items, onDone }: { items: MenuItem[]; onDone: () => void }) => (
  <div role="menu" className="min-w-[220px] max-w-[340px]">
    {items.map((item, i) =>
      item.separator ? (
        <div key={i} className="my-1 h-px bg-black/10 dark:bg-white/10" />
      ) : (
        <button
          key={i}
          role="menuitem"
          disabled={item.disabled}
          title={item.hint}
          className={`w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 ${
            item.disabled ? 'opacity-40 cursor-default' : 'hover:bg-blue-500/10'
          } ${item.danger ? 'text-red-600 dark:text-red-400' : ''}`}
          onMouseDown={e => {
            e.preventDefault();
            if (item.disabled || e.button !== 0) return;
            onDone();
            item.onSelect?.();
          }}
        >
          <span className="w-4 flex justify-center [&_svg]:w-4 [&_svg]:h-4">{item.checked ? '✓' : item.icon}</span>
          <span className="flex-1 min-w-0">
            <span className="block truncate">{item.label}</span>
            {item.hint && <span className="block text-[11px] opacity-60 truncate">{item.hint}</span>}
          </span>
          {item.shortcut && <span className="text-xs opacity-50 whitespace-nowrap">{item.shortcut}</span>}
        </button>
      )
    )}
  </div>
);

/** A ribbon button that opens a menu. */
export const MenuButton = ({
  label,
  icon,
  text,
  items,
  tour,
  align,
  hint,
  onOpen,
}: {
  label: string;
  icon?: React.ReactNode;
  text?: string;
  items: MenuItem[] | (() => MenuItem[]);
  tour?: string;
  align?: 'left' | 'right';
  hint?: string;
  onOpen?: () => void;
}) => {
  const { open, setOpen, anchorRef } = usePopover();
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        title={hint ? `${label}\n${hint}` : label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tour={tour}
        className={`h-8 px-1.5 rounded-md flex items-center gap-1 text-sm [&_svg]:w-[18px] [&_svg]:h-[18px] ${
          open ? 'bg-black/10 dark:bg-white/15' : 'hover:bg-black/5 dark:hover:bg-white/10'
        }`}
        onMouseDown={e => {
          e.preventDefault();
          if (e.button !== 0) return;
          if (!open) onOpen?.();
          setOpen(o => !o);
        }}
      >
        {icon}
        {text && <span className="whitespace-nowrap">{text}</span>}
        <ChevronDown className="!w-3 !h-3 opacity-60" />
      </button>
      <Popover anchor={anchorRef} open={open} onClose={() => setOpen(false)} align={align}>
        <MenuList items={typeof items === 'function' ? items() : items} onDone={() => setOpen(false)} />
      </Popover>
    </>
  );
};

/** A two-state switch for settings. */
export const Toggle = ({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) => (
  <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
    <input type="checkbox" className="sr-only peer" checked={checked} onChange={e => onChange(e.target.checked)} />
    <span
      aria-hidden
      className={`mt-0.5 w-9 h-5 shrink-0 rounded-full relative transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 ${
        checked ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
      }`}
    >
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`} />
    </span>
    <span>
      <span className="block text-sm font-medium">{label}</span>
      {description && <span className="block text-xs text-gray-500 dark:text-gray-400">{description}</span>}
    </span>
  </label>
);
