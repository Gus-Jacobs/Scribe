/**
 * Page view layout. The document is one continuous column; this pass makes
 * it look and flow like real sheets of paper by:
 *  - pushing "keep together" blocks (headings, images, rules, table rows)
 *    down to the next page when they would cross a page edge, and
 *  - letting text blocks (paragraphs, lists, quotes) break between lines,
 *    by giving the block a float whose shape covers the gap between pages,
 *    so the lines that would fall in the gap move to the next page.
 *
 * It never touches the Slate document: only inline styles / data attributes
 * on the rendered blocks, which are cleared and recomputed on each pass.
 *
 * Every top-level block declares how it paginates with `data-pg`:
 *   split  – text that may break between lines
 *   atomic – keep together
 *   table  – break between rows
 *   break  – manual page break
 */

export interface PageGeometry {
  /** Height of the text area of one page (page height minus top/bottom margins), px. */
  bodyHeight: number;
  /** Distance from the top of one page's text area to the next one's, px. */
  pitch: number;
  /** Current zoom (the surface is scaled with a CSS transform). */
  zoom: number;
}

export interface PaginationResult {
  pages: number;
  /** Unscaled height of the laid-out content, px. */
  contentHeight: number;
}

const MODIFIED = new WeakSet<HTMLElement>();
let modifiedList: HTMLElement[] = [];

const mark = (el: HTMLElement) => {
  if (!MODIFIED.has(el)) {
    MODIFIED.add(el);
    modifiedList.push(el);
  }
};

/** Remove everything a previous pass added. */
export const clearPagination = (): void => {
  for (const el of modifiedList) {
    el.style.removeProperty('margin-top');
    el.style.removeProperty('margin-bottom');
    el.style.removeProperty('padding-top');
    el.style.removeProperty('--pg-h');
    el.style.removeProperty('--pg-shape');
    el.removeAttribute('data-pg-split');
    el.removeAttribute('data-pg-pushed');
    MODIFIED.delete(el);
  }
  modifiedList = [];
};

type Write = () => void;

/** Text lines of a block (top/bottom in unscaled px relative to the root), merged per visual line. */
const lineBoxes = (el: HTMLElement, rootTop: number, zoom: number): { top: number; bottom: number }[] => {
  // Measure text only: element boxes (a list item, a paragraph in a list)
  // span several lines and would hide where the lines really are.
  const rects: { top: number; bottom: number }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: node =>
      node.textContent && (node.parentElement?.closest('[contenteditable="false"]') ?? null) === null
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  });
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects())) {
      if (r.height > 0) rects.push({ top: (r.top - rootTop) / zoom, bottom: (r.bottom - rootTop) / zoom });
    }
  }
  rects.sort((a, b) => a.top - b.top);
  const lines: { top: number; bottom: number }[] = [];
  for (const r of rects) {
    const last = lines[lines.length - 1];
    // Same visual line if the boxes overlap vertically by more than half.
    if (last && r.top < last.bottom - Math.min(r.bottom - r.top, last.bottom - last.top) / 2) {
      last.top = Math.min(last.top, r.top);
      last.bottom = Math.max(last.bottom, r.bottom);
    } else {
      lines.push({ ...r });
    }
  }
  return lines;
};

/**
 * Lay out pages. `root` is the editor's content element whose children are
 * the top-level blocks. Reads first, then writes, so the browser lays out
 * the document only once or twice per pass.
 */
export const paginate = (root: HTMLElement, geo: PageGeometry): PaginationResult => {
  clearPagination();
  const { bodyHeight, pitch, zoom } = geo;
  const rootRect = root.getBoundingClientRect();
  const rootTop = rootRect.top;
  const blocks = Array.from(root.children) as HTMLElement[];
  const writes: Write[] = [];

  // Read every block's natural position in one go.
  const natural = blocks.map(el => {
    const r = el.getBoundingClientRect();
    return { top: (r.top - rootTop) / zoom, bottom: (r.bottom - rootTop) / zoom };
  });

  const pageOf = (y: number) => Math.max(0, Math.floor(y / pitch));
  const bodyEnd = (page: number) => page * pitch + bodyHeight;
  const nextStart = (page: number) => (page + 1) * pitch;
  const inGap = (y: number) => y > bodyEnd(pageOf(y)) + 0.5;

  let shift = 0;
  let lastBottom = 0;

  const push = (el: HTMLElement, amount: number) => {
    if (amount <= 0.5) return;
    writes.push(() => {
      mark(el);
      el.style.marginTop = `${amount}px`;
      el.setAttribute('data-pg-pushed', '');
    });
    shift += amount;
  };

  for (let i = 0; i < blocks.length; i++) {
    const el = blocks[i];
    const kind = el.getAttribute('data-pg') ?? 'atomic';
    const top = natural[i].top + shift;
    const height = natural[i].bottom - natural[i].top;
    const page = pageOf(top);

    // A block that would start inside the gap between pages moves to the next page.
    if (inGap(top)) {
      push(el, nextStart(page) - top);
    }

    const t = natural[i].top + shift;
    const p = pageOf(t);
    const b = t + height;

    if (kind === 'break') {
      // Everything after a manual break starts on a new page.
      const fill = nextStart(p) - b;
      if (fill > 0) {
        writes.push(() => {
          mark(el);
          el.style.marginBottom = `${fill}px`;
        });
        shift += fill;
      }
      lastBottom = b + Math.max(0, fill);
      continue;
    }

    if (b <= bodyEnd(p) + 0.5) {
      lastBottom = b;
      continue;
    }

    if (kind === 'table') {
      const rows = Array.from((el as HTMLTableElement).rows ?? []) as HTMLTableRowElement[];
      const rowRects = rows.map(row => {
        const r = row.getBoundingClientRect();
        return { top: (r.top - rootTop) / zoom, bottom: (r.bottom - rootTop) / zoom };
      });
      const shiftBefore = shift;
      let extra = 0;
      rows.forEach((row, r) => {
        const rt = rowRects[r].top + shiftBefore + extra;
        const rh = rowRects[r].bottom - rowRects[r].top;
        const rp = pageOf(rt);
        if (rh > bodyHeight) return; // taller than a page: let it run over
        if (rt + rh > bodyEnd(rp) + 0.5 || inGap(rt)) {
          const amount = nextStart(rp) - rt;
          if (r === 0) {
            // Move the whole table so its top border goes with it.
            writes.push(() => {
              mark(el);
              el.style.marginTop = `${amount}px`;
            });
          } else {
            const cells = Array.from(row.cells) as HTMLElement[];
            const pads = cells.map(c => parseFloat(getComputedStyle(c).paddingTop) || 0);
            writes.push(() => {
              cells.forEach((c, ci) => {
                mark(c);
                c.style.paddingTop = `${pads[ci] + amount}px`;
              });
            });
          }
          extra += amount;
        }
      });
      shift += extra;
      lastBottom = natural[i].bottom + shift;
      continue;
    }

    if (kind === 'split') {
      const lines = lineBoxes(el, rootTop, zoom);
      if (lines.length > 1) {
        const style = getComputedStyle(el);
        const contentTop = natural[i].top + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.paddingTop) || 0);
        const shiftBefore = shift;
        const bands: { y: number; h: number }[] = [];
        let extra = 0;
        let pushedWhole = false;
        lines.forEach((line, li) => {
          if (pushedWhole) return;
          const lt = line.top + shiftBefore + extra;
          const lb = line.bottom + shiftBefore + extra;
          const lp = pageOf(lt);
          if (lb <= bodyEnd(lp) + 0.5 && !inGap(lt)) return;
          const amount = nextStart(lp) - lt;
          if (amount <= 0) return;
          if (li === 0) {
            push(el, amount);
            pushedWhole = true;
            return;
          }
          // Band coordinates are relative to the block's content box.
          bands.push({ y: lt - (contentTop + shiftBefore), h: amount });
          extra += amount;
        });
        if (pushedWhole) {
          // Re-run this block with the push applied.
          const pushedTop = natural[i].top + shift;
          const pushedPage = pageOf(pushedTop);
          if (pushedTop + height <= bodyEnd(pushedPage) + 0.5) {
            lastBottom = pushedTop + height;
            continue;
          }
          // Still crosses a page edge after moving: split the remainder.
          const delta = shift - shiftBefore;
          let extra2 = 0;
          lines.forEach((line, li) => {
            if (li === 0) return;
            const lt = line.top + shiftBefore + delta + extra2;
            const lb = line.bottom + shiftBefore + delta + extra2;
            const lp = pageOf(lt);
            if (lb <= bodyEnd(lp) + 0.5 && !inGap(lt)) return;
            const amount = nextStart(lp) - lt;
            if (amount <= 0) return;
            bands.push({ y: lt - (contentTop + shiftBefore + delta), h: amount });
            extra2 += amount;
          });
          extra = extra2;
        }
        if (bands.length > 0) {
          const total = bands[bands.length - 1].y + bands[bands.length - 1].h;
          // Start each band half a pixel low so the line above it never touches it.
          const shape =
            bands.length === 1
              ? `inset(${bands[0].y + 0.5}px 0 0 0)`
              : `polygon(${[
                  '0 0',
                  ...bands.flatMap(bd => [
                    `0 ${bd.y + 0.5}px`,
                    `100% ${bd.y + 0.5}px`,
                    `100% ${bd.y + bd.h}px`,
                    `0 ${bd.y + bd.h}px`,
                  ]),
                ].join(', ')})`;
          writes.push(() => {
            mark(el);
            el.setAttribute('data-pg-split', '');
            el.style.setProperty('--pg-h', `${total}px`);
            el.style.setProperty('--pg-shape', shape);
          });
          shift += extra;
        }
        lastBottom = natural[i].bottom + shift;
        continue;
      }
    }

    // Keep together (or a one-line text block): move it to the next page,
    // unless it is taller than a page anyway.
    if (height <= bodyHeight && t > p * pitch + 0.5) push(el, nextStart(p) - t);
    lastBottom = natural[i].bottom + shift;
  }

  for (const w of writes) w();

  const contentHeight = Math.max(lastBottom, 1);
  const pages = Math.max(1, Math.floor((contentHeight - 1) / pitch) + 1);
  return { pages, contentHeight };
};
