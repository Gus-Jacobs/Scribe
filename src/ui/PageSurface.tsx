import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Editor, Transforms } from 'slate';
import { ReactEditor, useSlateStatic } from 'slate-react';
import { DocSettings, expandHeaderFooter, pageDimensions, PX_PER_IN } from '../shared/document';
import { clearPagination, paginate } from '../editor/pagination';

/** Space between sheets in page view (unscaled px). */
export const PAGE_GAP = 28;

export interface PageInfo {
  pages: number;
}

/**
 * The paper. Page view shows real sheets with gaps, headers, footers and
 * page numbers, and flows the text from page to page; continuous view is one
 * long sheet. Both are scaled by the zoom level.
 */
const PageSurface = ({
  settings,
  pageView,
  zoom,
  revision,
  sheetClassName,
  sheetStyle,
  textClassName,
  textStyle,
  onPages,
  onEditHeaderFooter,
  children,
}: {
  settings: DocSettings;
  pageView: boolean;
  zoom: number;
  /** Bumped on every document change. */
  revision: number;
  sheetClassName: string;
  sheetStyle?: React.CSSProperties;
  textClassName: string;
  textStyle?: React.CSSProperties;
  onPages: (info: PageInfo) => void;
  onEditHeaderFooter: () => void;
  children: React.ReactNode;
}) => {
  const editor = useSlateStatic();
  const { width: wIn, height: hIn } = pageDimensions(settings.page);
  const W = wIn * PX_PER_IN;
  const H = hIn * PX_PER_IN;
  const m = settings.page.margins;
  const mt = m.top * PX_PER_IN;
  const mb = m.bottom * PX_PER_IN;
  const ml = m.left * PX_PER_IN;
  const mr = m.right * PX_PER_IN;
  const bodyHeight = Math.max(48, H - mt - mb);
  const pitch = H + PAGE_GAP;

  const [pages, setPages] = useState(1);
  const [contentHeight, setContentHeight] = useState(bodyHeight);
  const frame = useRef<number | null>(null);
  const lastHeight = useRef(-1);
  const onPagesRef = useRef(onPages);
  onPagesRef.current = onPages;

  const root = (): HTMLElement | null => {
    try {
      return ReactEditor.toDOMNode(editor, editor);
    } catch {
      return null;
    }
  };

  const layout = useCallback(() => {
    frame.current = null;
    const el = root();
    if (!el) return;
    let count = 1;
    let height: number;
    if (pageView) {
      const result = paginate(el, { bodyHeight, pitch, zoom });
      count = result.pages;
      height = result.contentHeight;
    } else {
      clearPagination();
      height = el.offsetHeight;
      count = Math.max(1, Math.ceil(height / bodyHeight));
    }
    lastHeight.current = el.offsetHeight;
    setPages(p => (p === count ? p : count));
    setContentHeight(h => (Math.abs(h - height) < 1 ? h : height));
    onPagesRef.current({ pages: count });
  }, [pageView, bodyHeight, pitch, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const schedule = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(layout);
  }, [layout]);

  // Re-flow after every edit and whenever the page setup, view or zoom changes.
  useLayoutEffect(() => {
    schedule();
  }, [revision, schedule]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    clearPagination();
  }, []);

  // Images loading, fonts arriving, etc. change heights without an edit.
  useEffect(() => {
    const el = root();
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (el.offsetHeight !== lastHeight.current) schedule();
    });
    ro.observe(el);
    document.fonts?.ready.then(() => schedule()).catch(() => undefined);
    return () => ro.disconnect();
  }, [schedule]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalHeight = pageView ? pages * pitch - PAGE_GAP : Math.max(H, mt + contentHeight + mb);

  const hf = settings.headerFooter;
  const hfAlign = (a: string): React.CSSProperties['textAlign'] => (a === 'left' || a === 'right' ? a : 'center');
  const showHF = (k: number) => !(hf.differentFirstPage && k === 0);

  const onSheetMouseDown = (e: React.MouseEvent) => {
    const el = root();
    if (!el || el.contains(e.target as globalThis.Node)) return;
    // Clicks in the margins put the caret in the document.
    e.preventDefault();
    try {
      const rect = el.getBoundingClientRect();
      if (e.clientY > rect.bottom) Transforms.select(editor, Editor.end(editor, []));
      ReactEditor.focus(editor);
    } catch {
      /* not mounted */
    }
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / zoom;
    const x = (e.clientX - box.left) / zoom;
    if (x < 0 || x > W) return;
    if (pageView) {
      const k = Math.floor(y / pitch);
      const within = y - k * pitch;
      if (within < 0 || within > H) return;
      if (within < mt || within > H - mb) onEditHeaderFooter();
    } else if (y < mt) {
      onEditHeaderFooter();
    }
  };

  const hfText = (text: string, k: number) => expandHeaderFooter(text, k + 1, pages);

  return (
    <div
      className="mx-auto print:hidden"
      style={{ width: W * zoom, height: totalHeight * zoom, marginTop: 24 * zoom, marginBottom: 48 }}
      data-tour="page"
    >
      <div
        style={{ width: W, height: totalHeight, transform: `scale(${zoom})`, transformOrigin: '0 0', position: 'relative' }}
        onMouseDown={onSheetMouseDown}
        onDoubleClick={onDoubleClick}
      >
        {pageView ? (
          Array.from({ length: pages }, (_, k) => (
            <div key={k} className={`scribe-sheet ${sheetClassName}`} style={{ ...sheetStyle, top: k * pitch, width: W, height: H }}>
              {showHF(k) && hf.headerText && (
                <div
                  className="scribe-hf"
                  style={{ top: Math.max(12, mt / 2 - 9), left: ml, right: mr, textAlign: hfAlign(hf.headerAlign) }}
                  title="Double-click to edit the header"
                >
                  {hfText(hf.headerText, k)}
                </div>
              )}
              {showHF(k) && hf.footerText && (
                <div
                  className="scribe-hf"
                  style={{ bottom: Math.max(12, mb / 2 - 9), left: ml, right: mr, textAlign: hfAlign(hf.footerAlign) }}
                >
                  {hfText(hf.footerText, k)}
                </div>
              )}
            </div>
          ))
        ) : (
          <div className={`scribe-sheet ${sheetClassName}`} style={{ ...sheetStyle, top: 0, width: W, height: totalHeight }}>
            {hf.headerText && (
              <div className="scribe-hf" style={{ top: Math.max(12, mt / 2 - 9), left: ml, right: mr, textAlign: hfAlign(hf.headerAlign) }}>
                {hfText(hf.headerText, 0)}
              </div>
            )}
          </div>
        )}
        <div className={textClassName} style={{ ...textStyle, position: 'absolute', top: mt, left: ml, width: W - ml - mr, ['--scribe-ml' as string]: `${ml}px`, ['--scribe-mr' as string]: `${mr}px` }}>
          {children}
        </div>
      </div>
    </div>
  );
};

export default PageSurface;
