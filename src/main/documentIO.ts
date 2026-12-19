import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import type { CustomElement } from '../CustomTypes';
import { parseDocxToSlate } from '../docxParser';
import { buildDocx } from '../exporters/docxWriter';
import { generateHtmlString } from '../exporters/htmlSerializer';
import { generateMarkdownString, generatePlainTextString } from '../exporters/markdownSerializer';
import { parsePdfToSlate } from '../parsers/pdfEngine';
import { processHtmlFile, processMarkdownFile, processTextFile } from '../parsers/textEngine';
import { DocSettings, normalizeSettings, parseScribeFile, serializeScribeFile } from '../shared/document';
import { pandocFromHtml, pandocToHtml } from './pandoc';

/** Reading and writing every supported format. */

export interface DocumentPayload {
  content: CustomElement[];
  settings?: DocSettings;
}

export interface LoadedDocument {
  content: unknown;
  fileType: 'slate' | 'html-import';
  settings?: DocSettings;
}

export const PANDOC_EXTENSIONS = new Set(['.odt', '.rtf', '.epub', '.tex']);

export const OPENABLE_EXTENSIONS = [
  'scribe', 'json', 'docx', 'pdf', 'odt', 'epub', 'tex', 'rtf', 'txt', 'md', 'markdown', 'html', 'htm',
];

/** Formats Scribe can write back to silently on Ctrl+S. */
export const RESAVABLE_EXTENSIONS = new Set(['.scribe', '.json', '.docx', '.odt', '.rtf', '.txt', '.md', '.html']);

export const isOpenablePath = (filePath: string): boolean =>
  OPENABLE_EXTENSIONS.includes(path.extname(filePath).slice(1).toLowerCase());

export const saveFilters = (pandoc: boolean) =>
  [
    { name: 'Scribe Document', extensions: ['scribe'] },
    { name: 'Word Document', extensions: ['docx'] },
    pandoc ? { name: 'OpenDocument Text', extensions: ['odt'] } : null,
    pandoc ? { name: 'Rich Text Format', extensions: ['rtf'] } : null,
    { name: 'Markdown', extensions: ['md'] },
    { name: 'HTML', extensions: ['html'] },
    { name: 'Plain Text', extensions: ['txt'] },
  ].filter((f): f is { name: string; extensions: string[] } => f !== null);

export const openFilters = (pandoc: boolean) => {
  const all = OPENABLE_EXTENSIONS.filter(ext => pandoc || !PANDOC_EXTENSIONS.has(`.${ext}`));
  return [
    { name: 'All Supported', extensions: all },
    { name: 'Scribe Documents', extensions: ['scribe'] },
    { name: 'Word Documents', extensions: ['docx'] },
    { name: 'PDF (text, beta)', extensions: ['pdf'] },
    ...(pandoc
      ? [
          { name: 'OpenDocument Text', extensions: ['odt'] },
          { name: 'eBooks', extensions: ['epub'] },
          { name: 'LaTeX', extensions: ['tex'] },
          { name: 'Rich Text Format', extensions: ['rtf'] },
        ]
      : []),
    { name: 'Text Files', extensions: ['txt'] },
    { name: 'Markdown Files', extensions: ['md', 'markdown'] },
    { name: 'HTML Files', extensions: ['html', 'htm'] },
  ];
};

export const readDocument = async (filePath: string): Promise<LoadedDocument> => {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.txt':
      return { content: processTextFile(filePath), fileType: 'slate' };
    case '.md':
    case '.markdown':
      return { content: processMarkdownFile(filePath), fileType: 'html-import' };
    case '.html':
    case '.htm':
      return { content: processHtmlFile(filePath), fileType: 'html-import' };
    case '.scribe':
    case '.json': {
      const { content, settings } = parseScribeFile(fs.readFileSync(filePath, 'utf-8'));
      return { content, settings, fileType: 'slate' };
    }
    case '.docx': {
      const { content, settings } = await parseDocxToSlate(fs.readFileSync(filePath));
      return { content, settings, fileType: 'slate' };
    }
    case '.pdf':
      return { content: await parsePdfToSlate(fs.readFileSync(filePath)), fileType: 'slate' };
    case '.odt':
    case '.epub':
    case '.tex':
    case '.rtf':
      return { content: await pandocToHtml(filePath), fileType: 'html-import' };
    default:
      throw new Error(`Scribe can't open ${ext || 'this kind of'} files.`);
  }
};

const titleFor = (filePath: string): string => path.basename(filePath, path.extname(filePath));

/** Write atomically: a crash mid-write never leaves a half-written document. */
const writeFileSafe = (filePath: string, data: string | Buffer): void => {
  const temp = `${filePath}.scribe-tmp-${process.pid}`;
  fs.writeFileSync(temp, data);
  try {
    fs.renameSync(temp, filePath);
  } catch {
    // Cross-device or locked target: fall back to a direct write.
    fs.writeFileSync(filePath, data);
    try { fs.unlinkSync(temp); } catch { /* already gone */ }
  }
};

export const writeDocument = async (filePath: string, payload: DocumentPayload): Promise<void> => {
  const { content } = payload;
  const settings = normalizeSettings(payload.settings);
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.docx':
      writeFileSafe(filePath, await buildDocx(content, settings, titleFor(filePath)));
      break;
    case '.odt':
    case '.rtf': {
      const html = generateHtmlString(content, titleFor(filePath), { pandoc: true, settings });
      const tempPath = path.join(app.getPath('temp'), `scribe-export-${Date.now()}.html`);
      fs.writeFileSync(tempPath, html, 'utf-8');
      try {
        await pandocFromHtml(tempPath, filePath, ext.slice(1));
      } finally {
        try { fs.unlinkSync(tempPath); } catch { /* already gone */ }
      }
      break;
    }
    case '.txt':
      writeFileSafe(filePath, generatePlainTextString(content));
      break;
    case '.md':
      writeFileSafe(filePath, generateMarkdownString(content));
      break;
    case '.html':
    case '.htm':
      writeFileSafe(filePath, generateHtmlString(content, titleFor(filePath), { settings }));
      break;
    case '.scribe':
    case '.json':
    default:
      writeFileSafe(filePath, serializeScribeFile(content, settings));
      break;
  }
};

/** Full printable HTML (page size, margins, header/footer) for PDF + print. */
export const printableHtml = (payload: DocumentPayload, title: string): string =>
  generateHtmlString(payload.content, title, { settings: normalizeSettings(payload.settings) });
