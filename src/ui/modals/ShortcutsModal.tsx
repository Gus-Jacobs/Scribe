import React, { useMemo, useState } from 'react';
import { displayKeys, SHORTCUTS, Shortcut, TYPING_TIPS } from '../../data/shortcuts';
import Modal, { inputClass } from '../Modal';

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="px-1.5 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 font-mono whitespace-nowrap">
    {children}
  </kbd>
);

const Row = ({ label, keys }: { label: string; keys: string }) => (
  <div className="flex items-center justify-between gap-4 py-1 border-b border-black/5 dark:border-white/5 text-sm">
    <span>{label}</span>
    <Kbd>{keys}</Kbd>
  </div>
);

/** Ctrl+/ cheat sheet: every shortcut, searchable. */
const ShortcutsModal = ({ onClose }: { onClose: () => void }) => {
  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();
  const matches = (label: string, keys: string) => !q || label.toLowerCase().includes(q) || keys.toLowerCase().includes(q);

  const groups = useMemo(() => {
    const map = new Map<string, Shortcut[]>();
    for (const s of SHORTCUTS) {
      if (!matches(s.label, s.keys)) continue;
      map.set(s.group, [...(map.get(s.group) ?? []), s]);
    }
    return Array.from(map.entries());
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const tips = TYPING_TIPS.filter(t => matches(t.label, t.keys));

  return (
    <Modal onClose={onClose} title="Keyboard shortcuts" size="xl">
      <input autoFocus className={`${inputClass} mb-4`} placeholder="Search shortcuts…" value={filter} onChange={e => setFilter(e.target.value)} />
      <div className="grid md:grid-cols-2 gap-x-8">
        {groups.map(([group, items]) => (
          <section key={group} className="mb-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60 mb-1">{group}</h3>
            {items.map(s => (
              <Row key={s.id} label={s.label} keys={displayKeys(s.keys)} />
            ))}
          </section>
        ))}
      </div>
      {tips.length > 0 && (
        <section className="mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60 mb-1">Typing tricks</h3>
          <div className="grid md:grid-cols-2 gap-x-8">
            {tips.map(t => (
              <Row key={t.keys} label={t.label} keys={t.keys} />
            ))}
          </div>
        </section>
      )}
      {groups.length === 0 && tips.length === 0 && <p className="text-sm opacity-60">No shortcuts match “{filter}”.</p>}
      <p className="text-xs opacity-60 mt-3">Press Ctrl+/ any time to see this list. Right-click a misspelled word for suggestions.</p>
    </Modal>
  );
};

export default ShortcutsModal;
