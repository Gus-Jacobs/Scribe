import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDocx } from '../../src/exporters/docxWriter';
import { parseDocxToSlate } from '../../src/docxParser';
import { DEFAULT_DOC_SETTINGS, DocSettings, cloneSettings } from '../../src/shared/document';
import type { CustomElement } from '../../src/CustomTypes';

/** Save as .docx with our writer, read it back with our importer. */
const roundTrip = async (content: unknown[], settings: DocSettings = DEFAULT_DOC_SETTINGS) => {
  const buffer = await buildDocx(content as CustomElement[], settings, 'Test');
  const parsed = await parseDocxToSlate(buffer);
  return { ...parsed, buffer };
};

const textOf = (node: unknown): string => {
  const n = node as { text?: string; children?: unknown[] };
  return n.text ?? (n.children ?? []).map(textOf).join('');
};

const find = (nodes: unknown[], predicate: (n: Record<string, unknown>) => boolean): Record<string, unknown> | undefined => {
  for (const node of nodes as Record<string, unknown>[]) {
    if (predicate(node)) return node;
    const kids = node.children as unknown[] | undefined;
    if (kids) {
      const found = find(kids, predicate);
      if (found) return found;
    }
  }
  return undefined;
};

describe('docx round trip', () => {
  it('keeps multiple spaces, leading spaces and tabs', async () => {
    const { content } = await roundTrip([
      { type: 'paragraph', children: [{ text: '     Five leading spaces' }] },
      { type: 'paragraph', children: [{ text: 'two  spaces\tand a tab' }] },
    ]);
    expect(textOf(content[0])).toBe('     Five leading spaces');
    expect(textOf(content[1])).toBe('two  spaces\tand a tab');
  });

  it('keeps first-line, hanging and whole-paragraph indents', async () => {
    const { content } = await roundTrip([
      { type: 'paragraph', firstLineIndent: true, children: [{ text: 'first' }] },
      { type: 'paragraph', hangingIndent: true, children: [{ text: 'hanging' }] },
      { type: 'paragraph', indent: 2, children: [{ text: 'two steps' }] },
      { type: 'paragraph', indent: 1, firstLineIndent: true, children: [{ text: 'both' }] },
    ]);
    expect(content[0]).toMatchObject({ firstLineIndent: true });
    expect(content[0]).not.toHaveProperty('indent');
    expect(content[1]).toMatchObject({ hangingIndent: true });
    expect(content[2]).toMatchObject({ indent: 2 });
    expect(content[3]).toMatchObject({ indent: 1, firstLineIndent: true });
  });

  it('keeps marks, headings, alignment and line spacing', async () => {
    const { content } = await roundTrip([
      { type: 'heading-one', children: [{ text: 'Title' }] },
      { type: 'heading-two', children: [{ text: 'Sub' }] },
      {
        type: 'paragraph',
        align: 'center',
        lineHeight: 2,
        children: [
          { text: 'bold', bold: true },
          { text: ' ' },
          { text: 'italic', italic: true },
          { text: ' ' },
          { text: 'under', underline: true },
          { text: ' ' },
          { text: 'big', fontSize: 24, fontFamily: 'Georgia', color: '#ff0000' },
        ],
      },
    ]);
    expect(content[0]).toMatchObject({ type: 'heading-one' });
    expect(content[1]).toMatchObject({ type: 'heading-two' });
    expect(content[2]).toMatchObject({ align: 'center', lineHeight: 2 });
    const kids = (content[2] as { children: Record<string, unknown>[] }).children;
    expect(kids.find(k => k.text === 'bold')).toMatchObject({ bold: true });
    expect(kids.find(k => k.text === 'italic')).toMatchObject({ italic: true });
    expect(kids.find(k => k.text === 'under')).toMatchObject({ underline: true });
    expect(kids.find(k => k.text === 'big')).toMatchObject({ fontSize: 24, fontFamily: 'Georgia', color: '#ff0000' });
  });

  it('keeps numbered vs bulleted lists', async () => {
    const { content } = await roundTrip([
      { type: 'numbered-list', children: [{ type: 'list-item', children: [{ text: 'one' }] }, { type: 'list-item', children: [{ text: 'two' }] }] },
      { type: 'paragraph', children: [{ text: 'between' }] },
      { type: 'bulleted-list', children: [{ type: 'list-item', children: [{ text: 'dot' }] }] },
    ]);
    expect(content.map(n => n.type)).toEqual(['numbered-list', 'paragraph', 'bulleted-list']);
    expect(textOf(content[0])).toBe('onetwo');
  });

  it('keeps checklists (checked and unchecked)', async () => {
    const { content } = await roundTrip([
      { type: 'check-list-item', checked: false, children: [{ text: 'todo' }] },
      { type: 'check-list-item', checked: true, children: [{ text: 'done' }] },
    ]);
    expect(content[0]).toMatchObject({ type: 'check-list-item', checked: false });
    expect(content[1]).toMatchObject({ type: 'check-list-item', checked: true });
    expect(textOf(content[0])).toBe('todo');
    expect(textOf(content[1])).toBe('done');
    // The exporter's strike-through styling is not baked into the text.
    expect((content[1] as { children: Record<string, unknown>[] }).children[0].strikethrough).toBeUndefined();
  });

  it('keeps tables with merged and shaded cells', async () => {
    const { content } = await roundTrip([
      {
        type: 'table',
        children: [
          { type: 'table-row', children: [{ type: 'table-cell', colSpan: 2, backgroundColor: '#dbeafe', children: [{ text: 'wide' }] }] },
          { type: 'table-row', children: [{ type: 'table-cell', children: [{ text: 'a' }] }, { type: 'table-cell', children: [{ text: 'b' }] }] },
        ],
      },
    ]);
    const table = find(content, n => n.type === 'table')!;
    const rows = table.children as { children: Record<string, unknown>[] }[];
    expect(rows[0].children[0]).toMatchObject({ colSpan: 2, backgroundColor: '#dbeafe' });
    expect(textOf(rows[1].children[1])).toBe('b');
  });

  it('keeps page breaks and horizontal rules', async () => {
    const { content } = await roundTrip([
      { type: 'paragraph', children: [{ text: 'page one' }] },
      { type: 'page-break', children: [{ text: '' }] },
      { type: 'paragraph', children: [{ text: 'page two' }] },
      { type: 'horizontal-rule', children: [{ text: '' }] },
      { type: 'paragraph', children: [{ text: 'end' }] },
    ]);
    const types = content.map(n => n.type);
    expect(types).toContain('page-break');
    expect(types).toContain('horizontal-rule');
    expect(types.indexOf('page-break')).toBeLessThan(types.indexOf('horizontal-rule'));
  });

  it('keeps page size, orientation, margins, header, footer and page numbers', async () => {
    const settings = cloneSettings(DEFAULT_DOC_SETTINGS);
    settings.page = { size: 'a4', orientation: 'landscape', margins: { top: 0.5, right: 0.75, bottom: 1, left: 1.25 } };
    settings.headerFooter = {
      headerText: 'Smith {page}',
      headerAlign: 'right',
      footerText: 'Page {page} of {pages}',
      footerAlign: 'center',
      differentFirstPage: true,
    };
    const { settings: back, buffer } = await roundTrip([{ type: 'paragraph', children: [{ text: 'x' }] }], settings);
    expect(back.page).toEqual(settings.page);
    expect(back.headerFooter).toEqual(settings.headerFooter);

    // The header holds a live PAGE field, not literal text.
    const zip = await JSZip.loadAsync(buffer);
    const headerName = Object.keys(zip.files).find(n => /^word\/header\d*\.xml$/.test(n))!;
    const header = await zip.file(headerName)!.async('string');
    expect(header).toContain('w:instr=" PAGE "');
    expect(header).not.toContain('SCRIBEPAGE');
    const doc = await zip.file('word/document.xml')!.async('string');
    expect(doc).toMatch(/<w:pgSz w:w="16834" w:h="11909" w:orient="landscape"\/>/);
    expect(doc).toContain('<w:titlePg/>');
  });

  it('produces XML that parses (no broken tags from the fixups)', async () => {
    const settings = cloneSettings(DEFAULT_DOC_SETTINGS);
    settings.headerFooter.footerText = '{page}';
    const { buffer } = await roundTrip(
      [{ type: 'paragraph', firstLineIndent: true, children: [{ text: 'a\tb  c' }] }],
      settings
    );
    const zip = await JSZip.loadAsync(buffer);
    const { JSDOM } = await import('jsdom');
    for (const name of Object.keys(zip.files).filter(n => n.endsWith('.xml'))) {
      const xml = await zip.file(name)!.async('string');
      const doc = new JSDOM(xml, { contentType: 'text/xml' }).window.document;
      expect(doc.getElementsByTagName('parsererror').length, name).toBe(0);
    }
  });
});
