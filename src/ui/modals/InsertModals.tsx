import React, { useState } from 'react';
import { SYMBOL_GROUPS } from '../../data/constants';
import { templateDescriptions, templates } from '../../data/templates';
import { iconList } from '../../icons';
import { renderIconValue } from '../Icon';
import Modal, { inputClass, primaryButton, secondaryButton } from '../Modal';

/** Add https:// to bare addresses like "example.com". */
export const normalizeUrl = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-z][a-z0-9+.-]*:|^#|^\//i.test(trimmed)) return trimmed;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
  return `https://${trimmed}`;
};

export const LinkModal = ({
  initialText,
  initialUrl,
  onInsert,
  onRemove,
  onClose,
}: {
  initialText: string;
  initialUrl: string;
  onInsert: (url: string, text: string) => void;
  onRemove?: () => void;
  onClose: () => void;
}) => {
  const [url, setUrl] = useState(initialUrl);
  const [text, setText] = useState(initialText);
  const submit = () => {
    const href = normalizeUrl(url);
    if (!href) return;
    onInsert(href, text.trim());
    onClose();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };
  return (
    <Modal onClose={onClose} title={initialUrl ? 'Edit link' : 'Insert link'}>
      <label className="block text-sm font-medium mb-1" htmlFor="link-url">Web address</label>
      <input id="link-url" autoFocus className={`${inputClass} mb-3`} value={url} placeholder="example.com" onChange={e => setUrl(e.target.value)} onKeyDown={onKey} />
      <label className="block text-sm font-medium mb-1" htmlFor="link-text">
        Text to show <span className="opacity-50 font-normal">(optional)</span>
      </label>
      <input id="link-text" className={`${inputClass} mb-2`} value={text} placeholder="Defaults to the address" onChange={e => setText(e.target.value)} onKeyDown={onKey} />
      <p className="text-xs opacity-60 mb-4">Tip: Ctrl+click a link in your document to open it.</p>
      <div className="flex justify-between gap-2">
        <div>
          {onRemove && (
            <button
              className="px-3 py-2 rounded-md text-red-600 hover:bg-red-500/10"
              onClick={() => {
                onRemove();
                onClose();
              }}
            >
              Remove link
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <button className={secondaryButton} onClick={onClose}>Cancel</button>
          <button className={primaryButton} onClick={submit} disabled={!url.trim()}>
            {initialUrl ? 'Update' : 'Insert'}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export const CitationModal = ({ onInsert, onClose }: { onInsert: (source: string) => void; onClose: () => void }) => {
  const [source, setSource] = useState('');
  const submit = () => {
    if (!source.trim()) return;
    onInsert(source.trim());
    onClose();
  };
  return (
    <Modal onClose={onClose} title="Insert citation">
      <label className="block text-sm font-medium mb-1" htmlFor="cite-src">Source</label>
      <input
        id="cite-src"
        autoFocus
        className={`${inputClass} mb-4`}
        value={source}
        placeholder="e.g. Smith, 2026, p. 14"
        onChange={e => setSource(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex justify-end gap-2">
        <button className={secondaryButton} onClick={onClose}>Cancel</button>
        <button className={primaryButton} onClick={submit} disabled={!source.trim()}>Insert</button>
      </div>
    </Modal>
  );
};

export const SymbolModal = ({ onInsert, onClose }: { onInsert: (char: string) => void; onClose: () => void }) => (
  <Modal onClose={onClose} title="Insert symbol" size="lg">
    <p className="text-sm opacity-60 -mt-2">Click to insert. Symbols are real text, so they work in Word, PDF and every export.</p>
    <div className="mt-2 max-h-[60vh] overflow-y-auto pr-1">
      {Object.keys(SYMBOL_GROUPS).map(group => (
        <div key={group}>
          <h3 className="text-sm font-semibold mt-4 opacity-80">{group}</h3>
          <div className="grid grid-cols-12 gap-1 mt-2">
            {SYMBOL_GROUPS[group].map((char, i) => (
              <button
                key={`${group}-${i}`}
                title={`Insert ${char}`}
                onMouseDown={e => {
                  e.preventDefault();
                  onInsert(char);
                }}
                className="h-10 rounded-md border border-transparent hover:border-blue-500 hover:bg-blue-500/10 flex justify-center items-center text-xl"
              >
                {char}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  </Modal>
);

export const IconModal = ({ onInsert, onClose }: { onInsert: (name: string) => void; onClose: () => void }) => (
  <Modal onClose={onClose} title="Insert icon" size="lg">
    <p className="text-sm opacity-60 -mt-2">Icons are pictures. For text that exports everywhere, use Symbol instead.</p>
    <div className="mt-2 max-h-[60vh] overflow-y-auto pr-1">
      {(Object.keys(iconList) as (keyof typeof iconList)[]).map(category => (
        <div key={category}>
          <h3 className="text-sm font-semibold capitalize mt-4 opacity-80">{category}</h3>
          <div className="grid grid-cols-8 gap-2 mt-2">
            {iconList[category].map((icon: { name: string; icon: unknown }) => (
              <button
                key={icon.name}
                title={icon.name}
                onClick={() => {
                  onInsert(icon.name);
                  onClose();
                }}
                className="h-12 rounded-md border border-gray-200 dark:border-gray-600 hover:border-blue-500 flex justify-center items-center"
              >
                <span className="text-2xl">{renderIconValue(icon.icon)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  </Modal>
);

/** Hover-to-size grid for inserting a table. */
export const TableSizePicker = ({ onPick }: { onPick: (rows: number, cols: number) => void }) => {
  const [hover, setHover] = useState({ r: 2, c: 2 });
  const MAX = 8;
  return (
    <div className="p-3">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${MAX}, 18px)` }} onMouseLeave={() => setHover({ r: 2, c: 2 })}>
        {Array.from({ length: MAX * MAX }, (_, i) => {
          const r = Math.floor(i / MAX) + 1;
          const c = (i % MAX) + 1;
          const on = r <= hover.r && c <= hover.c;
          return (
            <button
              key={i}
              aria-label={`${r} by ${c} table`}
              className={`w-[18px] h-[18px] rounded-sm border ${on ? 'bg-blue-500/40 border-blue-500' : 'border-gray-300 dark:border-gray-600'}`}
              onMouseEnter={() => setHover({ r, c })}
              onMouseDown={e => {
                e.preventDefault();
                onPick(r, c);
              }}
            />
          );
        })}
      </div>
      <div className="text-center text-xs mt-2 opacity-70">
        {hover.c} × {hover.r} table
      </div>
    </div>
  );
};

export const TemplateModal = ({ onApply, onClose }: { onApply: (name: string) => void; onClose: () => void }) => (
  <Modal onClose={onClose} title="New document" size="lg">
    <p className="text-sm opacity-60 -mt-2">Start from a blank page or a template.</p>
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-4 max-h-[60vh] overflow-y-auto pr-1">
      {Object.keys(templates).map(name => (
        <button
          key={name}
          autoFocus={name === 'Blank'}
          onClick={() => onApply(name)}
          className="p-3 rounded-lg border-2 border-gray-200 dark:border-gray-700 hover:border-blue-500 focus:border-blue-500 outline-none text-left"
        >
          <span className="block text-base font-medium">{name}</span>
          {templateDescriptions[name] && <span className="block text-xs opacity-60 mt-1">{templateDescriptions[name]}</span>}
        </button>
      ))}
    </div>
  </Modal>
);
