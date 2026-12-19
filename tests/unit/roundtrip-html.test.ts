// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { marked } from 'marked';
import { generateHtmlString, pageCss } from '../../src/exporters/htmlSerializer';
import { generateMarkdownString, generatePlainTextString } from '../../src/exporters/markdownSerializer';
import { htmlToSlate } from '../../src/editor/deserializeHtml';
import { DEFAULT_DOC_SETTINGS, cloneSettings, parseScribeFile, serializeScribeFile } from '../../src/shared/document';
import type { CustomElement } from '../../src/CustomTypes';

const textOf = (node: unknown): string => {
  const n = node as { text?: string; children?: unknown[] };
  return n.text ?? (n.children ?? []).map(textOf).join('');
};

const viaHtml = (content: unknown[]) => htmlToSlate(generateHtmlString(content as CustomElement[], 'T'));

describe('.html round trip', () => {
  it('keeps spaces, tabs and indents', () => {
    const out = viaHtml([
      { type: 'paragraph', children: [{ text: '     lead' }] },
      { type: 'paragraph', children: [{ text: 'a  b\tc' }] },
      { type: 'paragraph', firstLineIndent: true, children: [{ text: 'first' }] },
      { type: 'paragraph', hangingIndent: true, indent: 1, children: [{ text: 'hang' }] },
      { type: 'paragraph', indent: 3, children: [{ text: 'three' }] },
    ]);
    expect(textOf(out[0])).toBe('     lead');
    expect(textOf(out[1])).toBe('a  b\tc');
    expect(out[2]).toMatchObject({ firstLineIndent: true });
    expect(out[3]).toMatchObject({ hangingIndent: true, indent: 1 });
    expect(out[4]).toMatchObject({ indent: 3 });
  });

  it('keeps images, checklists, page breaks and tables', () => {
    const out = viaHtml([
      { type: 'image', url: 'data:image/png;base64,AAAA', width: 200, children: [{ text: '' }] },
      { type: 'check-list-item', checked: true, children: [{ text: 'done' }] },
      { type: 'page-break', children: [{ text: '' }] },
      {
        type: 'table',
        children: [{ type: 'table-row', children: [{ type: 'table-cell', colSpan: 2, children: [{ text: 'x' }] }] }],
      },
    ]);
    expect(out.map(n => n.type)).toEqual(['image', 'check-list-item', 'page-break', 'table']);
    expect(out[0]).toMatchObject({ url: 'data:image/png;base64,AAAA', width: 200 });
    expect(out[1]).toMatchObject({ checked: true });
    expect(textOf(out[1])).toBe('done');
    expect(out[3]).toMatchObject({ children: [{ children: [{ colSpan: 2 }] }] });
  });

  it('ignores source-code indentation in hand-written HTML', () => {
    const out = htmlToSlate('<body>\n  <p>\n    Hello   world\n  </p>\n  <ul>\n    <li> one </li>\n  </ul>\n</body>');
    expect(out).toEqual([
      { type: 'paragraph', children: [{ text: 'Hello world' }] },
      { type: 'bulleted-list', children: [{ type: 'list-item', children: [{ text: 'one' }] }] },
    ]);
  });

  it('reads Google Docs paste markup (bold wrapper with font-weight normal)', () => {
    const out = htmlToSlate(
      '<b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-weight:700">Bold</span><span> plain</span></p></b>'
    );
    const kids = (out[0] as { children: Record<string, unknown>[] }).children;
    expect(kids[0]).toMatchObject({ text: 'Bold', bold: true });
    expect(kids[1].bold).toBeUndefined();
  });
});

describe('.md round trip', () => {
  it('keeps headings, lists, checklists and leading spaces', () => {
    const md = generateMarkdownString([
      { type: 'heading-two', children: [{ text: 'Title' }] },
      { type: 'paragraph', children: [{ text: '    indented, not code' }] },
      { type: 'check-list-item', checked: false, children: [{ text: 'todo' }] },
      { type: 'check-list-item', checked: true, children: [{ text: 'done' }] },
      { type: 'numbered-list', children: [{ type: 'list-item', children: [{ text: 'one' }] }] },
    ] as CustomElement[]);
    const out = htmlToSlate(marked(md, { gfm: true, async: false }) as string);
    expect(out.map(n => n.type)).toEqual(['heading-two', 'paragraph', 'check-list-item', 'check-list-item', 'numbered-list']);
    expect(textOf(out[1])).toBe('    indented, not code');
    expect(out[2]).toMatchObject({ checked: false });
    expect(out[3]).toMatchObject({ checked: true });
  });

  it('plain text keeps checklist state and tabs', () => {
    const txt = generatePlainTextString([
      { type: 'check-list-item', checked: true, children: [{ text: 'done' }] },
      { type: 'paragraph', children: [{ text: 'a\tb' }] },
    ] as CustomElement[]);
    expect(txt).toBe('[x] done\na\tb\n');
  });
});

describe('.scribe file format', () => {
  it('saves settings and still opens Scribe 1.0 files', () => {
    const settings = cloneSettings(DEFAULT_DOC_SETTINGS);
    settings.page.size = 'a4';
    settings.headerFooter.footerText = '{page}';
    const content = [{ type: 'paragraph', children: [{ text: 'hi' }] }] as CustomElement[];
    const back = parseScribeFile(serializeScribeFile(content, settings));
    expect(back.content).toEqual(content);
    expect(back.settings).toEqual(settings);

    const legacy = parseScribeFile(JSON.stringify(content));
    expect(legacy.content).toEqual(content);
    expect(legacy.settings).toEqual(DEFAULT_DOC_SETTINGS);
  });

  it('rejects files that are not Scribe documents', () => {
    expect(() => parseScribeFile('{"hello": 1}')).toThrow(/not a valid Scribe document/);
  });
});

describe('page CSS for PDF and printing', () => {
  it('sets size, margins and header/footer boxes with page counters', () => {
    const settings = cloneSettings(DEFAULT_DOC_SETTINGS);
    settings.page = { size: 'letter', orientation: 'landscape', margins: { top: 1, right: 0.5, bottom: 1, left: 0.5 } };
    settings.headerFooter.headerText = 'Smith {page}';
    settings.headerFooter.footerText = 'Page {page} of {pages}';
    settings.headerFooter.differentFirstPage = true;
    const css = pageCss(settings);
    expect(css).toContain('size: 11in 8.5in');
    expect(css).toContain('margin: 1in 0.5in 1in 0.5in');
    expect(css).toContain('@top-right { content: "Smith " counter(page)');
    expect(css).toContain('@bottom-center { content: "Page " counter(page) " of " counter(pages)');
    expect(css).toContain('@page :first');
  });
});
