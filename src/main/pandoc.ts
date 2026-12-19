import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Pandoc is an optional, separately installed program that Scribe uses for
 * .odt / .rtf / .epub / .tex. Detect it once at startup so the UI can explain
 * what is missing instead of failing at save time.
 */

let pandocPath: string | null | undefined; // undefined = not checked yet

const runVersion = (command: string): Promise<boolean> =>
  new Promise(resolve => {
    try {
      execFile(command, ['--version'], { timeout: 8000, windowsHide: true }, error => resolve(!error));
    } catch {
      resolve(false);
    }
  });

/** Common install locations that may not be on a GUI app's PATH. */
const candidatePaths = (): string[] => {
  const list: string[] = [];
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA;
    if (local) list.push(path.join(local, 'Pandoc', 'pandoc.exe'));
    const pf = process.env.ProgramFiles;
    if (pf) list.push(path.join(pf, 'Pandoc', 'pandoc.exe'));
  } else {
    list.push('/opt/homebrew/bin/pandoc', '/usr/local/bin/pandoc', '/usr/bin/pandoc');
  }
  return list;
};

export const detectPandoc = async (): Promise<string | null> => {
  if (pandocPath !== undefined) return pandocPath;
  if (await runVersion('pandoc')) {
    pandocPath = 'pandoc';
    return pandocPath;
  }
  for (const candidate of candidatePaths()) {
    if (fs.existsSync(candidate) && (await runVersion(candidate))) {
      pandocPath = candidate;
      return pandocPath;
    }
  }
  pandocPath = null;
  return null;
};

export const PANDOC_MISSING_MESSAGE =
  'This format needs Pandoc, a free helper program that is not installed on this computer. ' +
  'Install it from https://pandoc.org/installing.html, then restart Scribe. ' +
  'Word (.docx), PDF, Markdown, HTML and text work without it.';

const run = (args: string[]): Promise<string> =>
  new Promise((resolve, reject) => {
    const cmd = pandocPath;
    if (!cmd) {
      reject(new Error(PANDOC_MISSING_MESSAGE));
      return;
    }
    execFile(cmd, args, { maxBuffer: 256 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr?.toString().trim() || error.message));
      else resolve(stdout.toString());
    });
  });

/** Convert a document Pandoc understands (.odt/.rtf/.epub/.tex) into HTML. */
export const pandocToHtml = async (filePath: string): Promise<string> => {
  if ((await detectPandoc()) === null) throw new Error(PANDOC_MISSING_MESSAGE);
  try {
    // --embed-resources inlines images as data URIs so they survive the import.
    return await run([filePath, '-t', 'html5', '--embed-resources', '--standalone']);
  } catch (embedError) {
    // Older Pandoc builds (<2.19) lack --embed-resources.
    console.warn('Pandoc --embed-resources unavailable, retrying without it:', embedError);
    return run([filePath, '-t', 'html5']);
  }
};

/** Write an HTML file out as .odt / .rtf. */
export const pandocFromHtml = async (htmlPath: string, outPath: string, format: string): Promise<void> => {
  if ((await detectPandoc()) === null) throw new Error(PANDOC_MISSING_MESSAGE);
  // --standalone is REQUIRED for RTF (otherwise a header-less fragment).
  await run([htmlPath, '-f', 'html', '-t', format, '--standalone', '-o', outPath]);
};
