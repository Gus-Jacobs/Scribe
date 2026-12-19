import React from 'react';
import { themes } from '../../data/themes';
import { Prefs } from '../../state/prefs';
import { Toggle } from '../controls';
import Modal from '../Modal';
import CustomThemeCreator from './CustomThemeCreator';

const THEME_LABELS: Record<string, string> = { auto: 'Match my computer' };

const SettingsModal = ({
  prefs,
  onChange,
  onClose,
  onResetTips,
}: {
  prefs: Prefs;
  onChange: (patch: Partial<Prefs>) => void;
  onClose: () => void;
  onResetTips: () => void;
}) => {
  const ac = prefs.autocorrect;
  const setAc = (key: keyof Prefs['autocorrect'], value: boolean) => onChange({ autocorrect: { ...ac, [key]: value } });
  const section = 'text-xs font-semibold uppercase tracking-wider opacity-60 mt-6 mb-2';
  const themeNames = ['auto', ...Object.keys(themes)];

  return (
    <Modal onClose={onClose} title="Settings" size="lg">
      <h3 className={section} style={{ marginTop: 0 }}>Appearance</h3>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {themeNames.map(name => {
          const spec = themes[name];
          return (
            <button
              key={name}
              onClick={() => onChange({ theme: name })}
              aria-pressed={prefs.theme === name}
              className={`p-2 rounded-lg border-2 text-left ${prefs.theme === name ? 'border-blue-500' : 'border-transparent hover:border-gray-300 dark:hover:border-gray-600'}`}
            >
              {name === 'auto' ? (
                <div className="w-full h-8 rounded overflow-hidden flex">
                  <div className="flex-1 bg-gray-100" />
                  <div className="flex-1 bg-gray-900" />
                </div>
              ) : name === 'custom' ? (
                <div className="w-full h-8 rounded" style={{ background: prefs.customTheme.background, border: '1px solid rgba(0,0,0,.1)' }} />
              ) : (
                <div className={`w-full h-8 rounded ${spec.background}`} />
              )}
              <span className="text-xs capitalize mt-1 block">{THEME_LABELS[name] ?? name}</span>
            </button>
          );
        })}
      </div>
      {prefs.theme === 'custom' && (
        <CustomThemeCreator customTheme={prefs.customTheme} onCustomThemeChange={customTheme => onChange({ customTheme })} />
      )}

      <h3 className={section}>Typing help</h3>
      <Toggle
        checked={ac.smartQuotes}
        onChange={v => setAc('smartQuotes', v)}
        label="Smart quotes"
        description={'Turn straight quotes " \' into curly ones “ ” ‘ ’ as you type'}
      />
      <Toggle checked={ac.dashes} onChange={v => setAc('dashes', v)} label="Dashes" description="Two hyphens -- become an em dash —" />
      <Toggle
        checked={ac.capitalize}
        onChange={v => setAc('capitalize', v)}
        label="Capitalize sentences"
        description="Capital letter at the start of a sentence, and “i” on its own becomes “I”"
      />
      <Toggle checked={ac.symbols} onChange={v => setAc('symbols', v)} label="Symbols" description="(c) → ©, (tm) → ™, -> → →, ... → …" />
      <Toggle
        checked={prefs.markdownShortcuts}
        onChange={v => onChange({ markdownShortcuts: v })}
        label="Markdown shortcuts"
        description="# + space for a heading, - + space for a bullet, [] + space for a checklist, and more"
      />
      <p className="text-xs opacity-60 mt-1">Changed your mind right after a correction? Press Ctrl+Z to undo just that change.</p>

      <h3 className={section}>Help</h3>
      <Toggle
        checked={prefs.showTips}
        onChange={v => onChange({ showTips: v })}
        label="Show feature tips"
        description="Short pop-ups that point out new features the first time you see them"
      />
      <button className="text-sm text-blue-600 dark:text-blue-400 hover:underline mt-1" onClick={onResetTips}>
        Show all tips again
      </button>
    </Modal>
  );
};

export default SettingsModal;
