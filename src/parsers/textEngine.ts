import * as fs from 'fs';
import { marked } from 'marked';

/** Plain text: one paragraph per line (Windows \r\n and old-Mac \r handled). */
export const processTextFile = (filePath: string): { type: 'paragraph'; children: { text: string }[] }[] => {
  const fileContent = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  return fileContent.split(/\r\n|\r|\n/).map(line => ({
    type: 'paragraph',
    children: [{ text: line }],
  }));
};

/** Markdown -> HTML (GitHub-flavored: tables, task lists, strikethrough). */
export const processMarkdownFile = (filePath: string): string => {
  const content = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  return marked(content, { gfm: true, async: false }) as string;
};

export const processHtmlFile = (filePath: string): string => fs.readFileSync(filePath, 'utf-8');
