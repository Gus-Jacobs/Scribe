import React from 'react';
import { Minus, Plus, FileText, ScrollText, ListTree } from 'lucide-react';
import { ZOOM_MAX, ZOOM_MIN } from '../state/prefs';

export interface DocStats {
  words: number;
  characters: number;
  /** Words in the current selection (0 when nothing is selected). */
  selectedWords: number;
}

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

export const nextZoom = (zoom: number, dir: 1 | -1): number => {
  if (dir > 0) return ZOOM_STEPS.find(z => z > zoom + 0.001) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find(z => z < zoom - 0.001) ?? ZOOM_MIN;
};

const readingTime = (words: number): string => {
  if (words === 0) return '';
  const minutes = Math.max(1, Math.round(words / 238));
  return `${minutes} min read`;
};

const fmt = (n: number) => n.toLocaleString();

const StatusBar = ({
  stats,
  pages,
  zoom,
  onZoom,
  pageView,
  onTogglePageView,
  showOutline,
  onToggleOutline,
  saveState,
  className,
  style,
}: {
  stats: DocStats;
  pages: number;
  zoom: number;
  onZoom: (z: number) => void;
  pageView: boolean;
  onTogglePageView: () => void;
  showOutline: boolean;
  onToggleOutline: () => void;
  saveState: string;
  className: string;
  style?: React.CSSProperties;
}) => {
  const btn = 'h-6 px-1.5 rounded flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/10';
  return (
    <div
      className={`print:hidden text-xs px-3 h-8 flex items-center gap-4 border-t border-black/10 dark:border-white/10 select-none ${className}`}
      style={style}
      data-tour="statusbar"
    >
      <button className={`${btn} ${showOutline ? 'bg-blue-500/15' : ''}`} onClick={onToggleOutline} title={'Outline\nA clickable list of your headings'}>
        <ListTree className="w-3.5 h-3.5" /> Outline
      </button>
      <span className="opacity-80" title="Pages in the document">
        {fmt(pages)} {pages === 1 ? 'page' : 'pages'}
      </span>
      <span className="opacity-80" data-tour="wordcount" title={stats.selectedWords > 0 ? 'Words selected / words in the document' : 'Words in the document'}>
        {stats.selectedWords > 0 ? `${fmt(stats.selectedWords)} of ${fmt(stats.words)} words` : `${fmt(stats.words)} words`}
      </span>
      <span className="opacity-60 hidden md:inline">{fmt(stats.characters)} characters</span>
      {stats.words > 0 && <span className="opacity-60 hidden lg:inline">{readingTime(stats.words)}</span>}
      <span className="opacity-60 ml-auto whitespace-nowrap">{saveState}</span>
      <div className="flex items-center gap-0.5">
        <button
          className={`${btn} ${pageView ? 'bg-blue-500/15' : ''}`}
          onClick={() => !pageView && onTogglePageView()}
          title={'Page view\nShows separate sheets of paper, like the printout'}
        >
          <FileText className="w-3.5 h-3.5" />
        </button>
        <button
          className={`${btn} ${!pageView ? 'bg-blue-500/15' : ''}`}
          onClick={() => pageView && onTogglePageView()}
          title={'Continuous view\nOne long page, no page gaps'}
        >
          <ScrollText className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex items-center gap-1" data-tour="zoom">
        <button className={btn} onClick={() => onZoom(nextZoom(zoom, -1))} title="Zoom out (Ctrl+-)" disabled={zoom <= ZOOM_MIN}>
          <Minus className="w-3.5 h-3.5" />
        </button>
        <input
          type="range"
          aria-label="Zoom"
          min={ZOOM_MIN * 100}
          max={ZOOM_MAX * 100}
          step={5}
          value={Math.round(zoom * 100)}
          onChange={e => onZoom(Number(e.target.value) / 100)}
          className="w-24 accent-blue-600"
        />
        <button className={btn} onClick={() => onZoom(nextZoom(zoom, 1))} title="Zoom in (Ctrl+=)" disabled={zoom >= ZOOM_MAX}>
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button className={`${btn} w-12 justify-center tabular-nums`} onClick={() => onZoom(1)} title="Reset zoom to 100% (Ctrl+0)">
          {Math.round(zoom * 100)}%
        </button>
      </div>
    </div>
  );
};

export default StatusBar;
