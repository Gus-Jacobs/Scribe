import HTMLToDOCX from '@turbodocx/html-to-docx';
import JSZip from 'jszip';
import type { CustomElement } from '../CustomTypes';
import { DocSettings, hasHeaderFooter, normalizeSettings, pageDimensions } from '../shared/document';
import {
  DOCX_PAGES_TOKEN,
  DOCX_PAGE_TOKEN,
  DOCX_TAB_SENTINEL,
  FIRST_LINE_MARKER_PX,
  HANGING_MARKER_PX,
  generateHtmlString,
  headerFooterHtml,
} from './htmlSerializer';

/**
 * Slate -> .docx. The HTML bridge (htmlSerializer + html-to-docx) produces the
 * package; applyDocxFixups then rewrites the constructs html-to-docx cannot
 * express on its own. Pure Node code (no Electron), so it is unit-tested.
 */

const TWIPS_PER_IN = 1440;
const TWIPS_PER_PX = 15;
/** One indent step = 0.5in. */
const STEP_TWIPS = 720;

const xmlEscape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The serializer marks first-line / hanging indents with 1px / 2px of extra
 * left margin (15 / 30 twips): a value real indents (multiples of 720) never
 * produce. Convert the marker into Word's own w:firstLine / w:hanging.
 */
const fixIndents = (xml: string): string =>
  xml.replace(/<w:ind\b([^>]*?)\/>/g, (tag, attrs: string) => {
    const leftMatch = attrs.match(/w:(?:left|start)="(-?\d+)"/);
    if (!leftMatch) return tag;
    const left = parseInt(leftMatch[1], 10);
    const remainder = ((left % STEP_TWIPS) + STEP_TWIPS) % STEP_TWIPS;
    const firstLine = FIRST_LINE_MARKER_PX * TWIPS_PER_PX;
    const hanging = HANGING_MARKER_PX * TWIPS_PER_PX;
    const base = left - remainder;
    const rest = attrs
      .replace(/\s*w:(?:left|start|firstLine|hanging)="-?\d+"/g, '')
      .trim();
    const extra = rest ? ` ${rest}` : '';
    if (remainder === firstLine) return `<w:ind w:left="${base}" w:firstLine="${STEP_TWIPS}"${extra}/>`;
    if (remainder === hanging) return `<w:ind w:left="${base + STEP_TWIPS}" w:hanging="${STEP_TWIPS}"${extra}/>`;
    return tag;
  });

/** Every <w:t> must preserve spaces (leading/trailing ones are otherwise dropped by Word). */
const preserveSpaces = (xml: string): string =>
  xml.replace(/<w:t>/g, '<w:t xml:space="preserve">');

/** Split runs at the tab sentinel and insert real <w:tab/> elements. */
const fixTabs = (xml: string): string => {
  if (!xml.includes(DOCX_TAB_SENTINEL)) return xml;
  return xml.replace(/<w:t(\s[^>]*)?>([^<]*)<\/w:t>/g, (whole, _attrs: string | undefined, text: string) => {
    if (!text.includes(DOCX_TAB_SENTINEL)) return whole;
    return text
      .split(DOCX_TAB_SENTINEL)
      .map(part => (part === '' ? '' : `<w:t xml:space="preserve">${part}</w:t>`))
      .join('<w:tab/>');
  });
};

/**
 * Replace page-number placeholders inside a header/footer part with live
 * fields. A run holding a placeholder is split into text-field-text runs
 * that share the original run properties. html-to-docx writes header/footer
 * parts with an unprefixed default namespace, so match `w:` optionally.
 */
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const fixPageFields = (xml: string): string => {
  if (!xml.includes(DOCX_PAGE_TOKEN) && !xml.includes(DOCX_PAGES_TOKEN)) return xml;
  const tokenRe = new RegExp(`(${DOCX_PAGES_TOKEN}|${DOCX_PAGE_TOKEN})`);
  return xml.replace(/<(w:)?r>((?:(?!<\/(?:w:)?r>).)*?)<\/(?:w:)?r>/gs, (run, prefix: string | undefined, inner: string) => {
    const p = prefix ?? '';
    const textMatch = inner.match(/<(?:w:)?t(?:\s[^>]*)?>([^<]*)<\/(?:w:)?t>/);
    if (!textMatch || !tokenRe.test(textMatch[1])) return run;
    const rPr = (inner.match(/<(?:w:)?rPr>.*?<\/(?:w:)?rPr>|<(?:w:)?rPr\/>/s) ?? [''])[0];
    const textRun = (t: string) => (t ? `<${p}r>${rPr}<${p}t xml:space="preserve">${t}</${p}t></${p}r>` : '');
    const fieldRun = (instr: string) =>
      `<${p}fldSimple xmlns:w="${W_NS}" w:instr=" ${instr} "><${p}r>${rPr}<${p}t>1</${p}t></${p}r></${p}fldSimple>`;
    return textMatch[1]
      .split(tokenRe)
      .map(part =>
        part === DOCX_PAGE_TOKEN ? fieldRun('PAGE') : part === DOCX_PAGES_TOKEN ? fieldRun('NUMPAGES') : textRun(part)
      )
      .join('');
  });
};

/** html-to-docx keeps portrait width/height with orient="landscape"; Word needs w > h. */
const fixLandscape = (xml: string): string =>
  xml.replace(/<w:pgSz\b([^>]*)\/>/g, (tag, attrs: string) => {
    if (!/w:orient="landscape"/.test(attrs)) return tag;
    const w = parseInt((attrs.match(/w:w="(\d+)"/) ?? [])[1] ?? '', 10);
    const h = parseInt((attrs.match(/w:h="(\d+)"/) ?? [])[1] ?? '', 10);
    if (!(w > 0 && h > 0) || w >= h) return tag;
    return `<w:pgSz w:w="${h}" w:h="${w}" w:orient="landscape"/>`;
  });

export const applyDocxFixups = async (buffer: Buffer): Promise<Buffer> => {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) return buffer;
  const xml = await docFile.async('string');
  zip.file('word/document.xml', fixLandscape(fixTabs(fixIndents(preserveSpaces(xml)))));

  const parts = Object.keys(zip.files).filter(name => /^word\/(header|footer)\d*\.xml$/.test(name));
  for (const name of parts) {
    const partXml = await zip.file(name)!.async('string');
    zip.file(name, fixPageFields(preserveSpaces(partXml)));
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

export const buildDocx = async (
  content: CustomElement[],
  rawSettings: DocSettings | undefined,
  title: string
): Promise<Buffer> => {
  const settings = normalizeSettings(rawSettings);
  const { page, headerFooter } = settings;
  const html = generateHtmlString(content, title, { docx: true });
  const { width, height } = pageDimensions(page);
  const header = headerFooterHtml(headerFooter, 'header');
  const footer = headerFooterHtml(headerFooter, 'footer');
  const twips = (inches: number) => Math.round(inches * TWIPS_PER_IN);

  const raw = await HTMLToDOCX(
    html,
    header,
    {
      table: { row: { cantSplit: true } },
      font: 'Calibri',
      fontSize: 24, // 12pt, matching the editor default
      title: xmlEscape(title),
      creator: 'Scribe',
      lastModifiedBy: 'Scribe',
      orientation: page.orientation,
      pageSize: { width: twips(width), height: twips(height) },
      margins: {
        top: twips(page.margins.top),
        right: twips(page.margins.right),
        bottom: twips(page.margins.bottom),
        left: twips(page.margins.left),
        header: Math.min(720, twips(page.margins.top / 2)),
        footer: Math.min(720, twips(page.margins.bottom / 2)),
      },
      header: !!header,
      footer: !!footer,
      skipFirstHeaderFooter: headerFooter.differentFirstPage && hasHeaderFooter(headerFooter),
    },
    footer
  );
  return applyDocxFixups(Buffer.from(raw as ArrayBuffer));
};
