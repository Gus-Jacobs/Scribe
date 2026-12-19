import React, { useState } from 'react';
import {
  DocSettings,
  HeaderFooter,
  HFAlign,
  MARGIN_PRESETS,
  Margins,
  Orientation,
  PAGE_SIZES,
  PageSetup,
  PageSizeName,
  pageDimensions,
} from '../../shared/document';
import Modal, { inputClass, primaryButton, secondaryButton } from '../Modal';

const sameMargins = (a: Margins, b: Margins) =>
  a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

/** A small to-scale picture of the page with its margins. */
const PagePreview = ({ page }: { page: PageSetup }) => {
  const { width, height } = pageDimensions(page);
  const scale = 120 / Math.max(width, height);
  const m = page.margins;
  return (
    <div className="flex items-center justify-center h-[140px]">
      <div className="relative bg-white shadow-md border border-gray-300" style={{ width: width * scale, height: height * scale }}>
        <div
          className="absolute border border-dashed border-blue-400 bg-[repeating-linear-gradient(to_bottom,#d1d5db_0,#d1d5db_1px,transparent_1px,transparent_6px)]"
          style={{ top: m.top * scale, left: m.left * scale, right: m.right * scale, bottom: m.bottom * scale }}
        />
      </div>
    </div>
  );
};

export const PageSetupModal = ({
  settings,
  onApply,
  onClose,
}: {
  settings: DocSettings;
  onApply: (page: PageSetup) => void;
  onClose: () => void;
}) => {
  const [page, setPage] = useState<PageSetup>(() => JSON.parse(JSON.stringify(settings.page)));
  const [error, setError] = useState('');
  const { width, height } = pageDimensions(page);

  const setMargin = (key: keyof Margins, value: string) => {
    const n = parseFloat(value);
    setPage(p => ({ ...p, margins: { ...p.margins, [key]: Number.isFinite(n) ? n : 0 } }));
  };

  const apply = () => {
    const m = page.margins;
    if ([m.top, m.right, m.bottom, m.left].some(v => v < 0 || v > 4)) {
      setError('Margins must be between 0 and 4 inches.');
      return;
    }
    if (m.left + m.right > width - 1 || m.top + m.bottom > height - 1) {
      setError('Those margins leave less than an inch for text. Try smaller margins.');
      return;
    }
    onApply(page);
    onClose();
  };

  const label = 'block text-sm font-medium mb-1';
  return (
    <Modal onClose={onClose} title="Page setup" size="lg">
      <div className="grid grid-cols-[1fr_180px] gap-6">
        <div className="space-y-4">
          <div>
            <label className={label} htmlFor="ps-size">Paper size</label>
            <select
              id="ps-size"
              className={inputClass}
              value={page.size}
              onChange={e => setPage(p => ({ ...p, size: e.target.value as PageSizeName }))}
            >
              {(Object.keys(PAGE_SIZES) as PageSizeName[]).map(k => (
                <option key={k} value={k}>{PAGE_SIZES[k].label}</option>
              ))}
            </select>
          </div>
          <div>
            <span className={label}>Orientation</span>
            <div className="flex gap-2">
              {(['portrait', 'landscape'] as Orientation[]).map(o => (
                <button
                  key={o}
                  onClick={() => setPage(p => ({ ...p, orientation: o }))}
                  className={`flex-1 py-2 rounded-md border-2 text-sm capitalize ${
                    page.orientation === o ? 'border-blue-500 bg-blue-500/10' : 'border-gray-200 dark:border-gray-600'
                  }`}
                >
                  {o === 'portrait' ? '▯ ' : '▭ '}
                  {o}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Margins</span>
            <div className="flex flex-wrap gap-2 mb-3">
              {MARGIN_PRESETS.map(preset => (
                <button
                  key={preset.name}
                  onClick={() => setPage(p => ({ ...p, margins: { ...preset.margins } }))}
                  className={`px-3 py-1.5 rounded-md border text-sm ${
                    sameMargins(page.margins, preset.margins) ? 'border-blue-500 bg-blue-500/10' : 'border-gray-200 dark:border-gray-600'
                  }`}
                >
                  {preset.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(['top', 'bottom', 'left', 'right'] as (keyof Margins)[]).map(k => (
                <div key={k}>
                  <label className="block text-xs capitalize mb-0.5 opacity-70" htmlFor={`ps-${k}`}>{k} (in)</label>
                  <input
                    id={`ps-${k}`}
                    type="number"
                    step={0.05}
                    min={0}
                    max={4}
                    className={inputClass}
                    value={page.margins[k]}
                    onChange={e => setMargin(k, e.target.value)}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div>
          <PagePreview page={page} />
          <p className="text-xs text-center opacity-60 mt-2">
            {width.toFixed(2)} × {height.toFixed(2)} in
          </p>
        </div>
      </div>
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
      <p className="text-xs opacity-60 mt-4">Applies to this document. Saved in .scribe and Word files, and used for PDF and printing.</p>
      <div className="flex justify-end gap-2 mt-4">
        <button className={secondaryButton} onClick={onClose}>Cancel</button>
        <button className={primaryButton} onClick={apply}>Apply</button>
      </div>
    </Modal>
  );
};

const HF_PRESETS: { name: string; hint: string; value: Partial<HeaderFooter> }[] = [
  { name: 'None', hint: 'No header or footer', value: { headerText: '', footerText: '' } },
  { name: 'Page number', hint: 'Bottom center: 1, 2, 3…', value: { headerText: '', footerText: '{page}', footerAlign: 'center' } },
  { name: 'Page X of Y', hint: 'Bottom center: Page 1 of 5', value: { headerText: '', footerText: 'Page {page} of {pages}', footerAlign: 'center' } },
  { name: 'Top right number', hint: 'Top right: 1, 2, 3…', value: { headerText: '{page}', headerAlign: 'right', footerText: '' } },
  { name: 'MLA', hint: 'Top right: Last name and page number', value: { headerText: 'Lastname {page}', headerAlign: 'right', footerText: '' } },
];

const AlignPicker = ({ value, onChange, name }: { value: HFAlign; onChange: (v: HFAlign) => void; name: string }) => (
  <div className="flex rounded-md border border-gray-300 dark:border-gray-600 overflow-hidden shrink-0" role="radiogroup" aria-label={`${name} alignment`}>
    {(['left', 'center', 'right'] as HFAlign[]).map(a => (
      <button
        key={a}
        role="radio"
        aria-checked={value === a}
        onClick={() => onChange(a)}
        className={`px-2.5 py-1.5 text-xs capitalize ${value === a ? 'bg-blue-600 text-white' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
      >
        {a}
      </button>
    ))}
  </div>
);

export const HeaderFooterModal = ({
  settings,
  onApply,
  onClose,
}: {
  settings: DocSettings;
  onApply: (hf: HeaderFooter) => void;
  onClose: () => void;
}) => {
  const [hf, setHf] = useState<HeaderFooter>({ ...settings.headerFooter });
  const [focus, setFocus] = useState<'headerText' | 'footerText'>('footerText');

  const insertToken = (token: string) => {
    setHf(h => ({ ...h, [focus]: `${h[focus]}${h[focus] && !h[focus].endsWith(' ') ? ' ' : ''}${token}` }));
  };

  const preview = (text: string) => text.replace(/\{page\}/gi, '1').replace(/\{pages\}/gi, '3');

  return (
    <Modal onClose={onClose} title="Header & footer" size="lg">
      <p className="text-sm opacity-70 mb-4">
        Text that repeats on every page. Use the buttons to add live page numbers. Double-click the top or bottom margin of a page to come back here.
      </p>
      <div className="flex flex-wrap gap-2 mb-5">
        {HF_PRESETS.map(p => (
          <button
            key={p.name}
            title={p.hint}
            onClick={() => setHf(h => ({ ...h, ...p.value }))}
            className="px-3 py-1.5 rounded-md border border-gray-200 dark:border-gray-600 text-sm hover:border-blue-500"
          >
            {p.name}
          </button>
        ))}
      </div>
      {(['header', 'footer'] as const).map(which => {
        const textKey = which === 'header' ? 'headerText' : 'footerText';
        const alignKey = which === 'header' ? 'headerAlign' : 'footerAlign';
        return (
          <div key={which} className="mb-4">
            <label className="block text-sm font-medium mb-1 capitalize" htmlFor={`hf-${which}`}>{which}</label>
            <div className="flex gap-2">
              <input
                id={`hf-${which}`}
                className={inputClass}
                value={hf[textKey]}
                placeholder={which === 'header' ? 'e.g. Smith {page}' : 'e.g. Page {page} of {pages}'}
                onFocus={() => setFocus(textKey)}
                onChange={e => setHf(h => ({ ...h, [textKey]: e.target.value }))}
              />
              <AlignPicker name={which} value={hf[alignKey]} onChange={v => setHf(h => ({ ...h, [alignKey]: v }))} />
            </div>
          </div>
        );
      })}
      <div className="flex items-center gap-2 mb-4">
        <span className="text-sm opacity-70">Insert into {focus === 'headerText' ? 'header' : 'footer'}:</span>
        <button className="px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 hover:border-blue-500" onClick={() => insertToken('{page}')}>
          Page number
        </button>
        <button className="px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 hover:border-blue-500" onClick={() => insertToken('{pages}')}>
          Total pages
        </button>
      </div>
      <label className="flex items-center gap-2 text-sm mb-4 cursor-pointer">
        <input type="checkbox" checked={hf.differentFirstPage} onChange={e => setHf(h => ({ ...h, differentFirstPage: e.target.checked }))} />
        Leave the first page blank (for title pages)
      </label>
      <div className="rounded-lg border border-gray-200 dark:border-gray-600 p-3 text-xs bg-gray-50 dark:bg-gray-900/40">
        <div className="opacity-60 mb-1">Preview (page 1 of 3{hf.differentFirstPage ? ', shown from page 2' : ''})</div>
        <div className="bg-white text-gray-600 rounded shadow-sm px-3 py-2 font-[Calibri,Carlito,Arial,sans-serif]">
          <div style={{ textAlign: hf.headerAlign, minHeight: 16 }}>{preview(hf.headerText)}</div>
          <div className="my-2 h-10 bg-[repeating-linear-gradient(to_bottom,#e5e7eb_0,#e5e7eb_1px,transparent_1px,transparent_7px)]" />
          <div style={{ textAlign: hf.footerAlign, minHeight: 16 }}>{preview(hf.footerText)}</div>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button className={secondaryButton} onClick={onClose}>Cancel</button>
        <button
          className={primaryButton}
          onClick={() => {
            onApply(hf);
            onClose();
          }}
        >
          Apply
        </button>
      </div>
    </Modal>
  );
};
