/**
 * Feature tutorials ("tips"). Each one points at a control (by its
 * `data-tour` attribute) and explains it in a sentence or two.
 *
 * Tutorials for features that are new in a release start UNSEEN, so they pop
 * up the first time the user is on the right tab, until "Got it" is clicked.
 * Tutorials for features that already existed (`since` older than the first
 * version with tips) start as seen; they can still be replayed from the
 * Tutorials menu.
 */

export type RibbonTabName = 'File' | 'Home' | 'Insert' | 'Layout' | 'References' | 'View';

export interface Tutorial {
  id: string;
  title: string;
  body: string;
  /** `data-tour` value of the control to point at. */
  target: string;
  /** Ribbon tab the target lives on (omit for always-visible controls). */
  tab?: RibbonTabName;
  /** App version the feature arrived in. */
  since: string;
}

/** Tips only exist from this version on; anything older starts as seen. */
export const FIRST_TIPS_VERSION = '1.2.0';

export const TUTORIALS: Tutorial[] = [
  {
    id: 'tutorials-menu',
    title: 'Tips live here',
    body: 'New features show a short tip like this the first time you see them. Open this menu any time to replay a tip.',
    target: 'tutorials',
    since: '1.2.0',
  },
  {
    id: 'indent',
    title: 'Indents, like Word',
    body: 'Press Tab at the start of a paragraph to indent its first line, and Tab again to indent the whole paragraph. Shift+Tab undoes it. "First line" and "Hanging" do the same here, without the keyboard.',
    target: 'indent',
    tab: 'Home',
    since: '1.2.0',
  },
  {
    id: 'styles',
    title: 'Paragraph styles',
    body: 'Pick Normal text, Heading 1–3 or Quote here. Shortcut: type # and a space at the start of a line for a heading, - and a space for a bullet, [] and a space for a checklist.',
    target: 'styles',
    tab: 'Home',
    since: '1.2.0',
  },
  {
    id: 'fonts',
    title: 'Fonts that are really on your computer',
    body: 'The font and size boxes show what is under your cursor. The list only offers fonts you have installed, each shown in its own style. You can also type a size, like 13.',
    target: 'font',
    tab: 'Home',
    since: '1.2.0',
  },
  {
    id: 'checklist',
    title: 'Checklists',
    body: 'Make a to-do list with boxes you can tick. Press Enter for the next item; Enter on an empty item ends the list.',
    target: 'checklist',
    tab: 'Home',
    since: '1.2.0',
  },
  {
    id: 'painter',
    title: 'Format painter',
    body: 'Click in text that looks the way you want, click the brush, then select other text to give it the same look. Double-click the brush to paint several places; press Esc when done.',
    target: 'painter',
    tab: 'Home',
    since: '1.2.0',
  },
  {
    id: 'find',
    title: 'Find & replace',
    body: 'Ctrl+F finds text and highlights every match. Ctrl+H also replaces. Enter jumps to the next match.',
    target: 'find',
    tab: 'Home',
    since: '1.2.0',
  },
  {
    id: 'export',
    title: 'Save a copy in another format',
    body: 'Export a PDF, Word, Markdown, web page or plain text copy, without changing the file you are working on.',
    target: 'export',
    tab: 'File',
    since: '1.2.0',
  },
  {
    id: 'recent',
    title: 'Recent files',
    body: 'Your last 10 documents, one click away. You can also drag a file onto the window to open it.',
    target: 'recent',
    tab: 'File',
    since: '1.2.0',
  },
  {
    id: 'share',
    title: 'Share',
    body: 'Save a PDF and Scribe shows it in its folder, ready to attach to an email or upload anywhere.',
    target: 'share',
    tab: 'File',
    since: '1.2.0',
  },
  {
    id: 'page-setup',
    title: 'Page size and margins',
    body: 'Choose Letter, A4 or Legal paper, portrait or landscape, and the margins. Your PDF, Word file and printout follow these settings.',
    target: 'page-setup',
    tab: 'Layout',
    since: '1.2.0',
  },
  {
    id: 'header-footer',
    title: 'Headers, footers and page numbers',
    body: 'Add text that repeats on every page, with live page numbers. There is an MLA preset too. Double-click the top or bottom of any page to edit it.',
    target: 'header-footer',
    tab: 'Layout',
    since: '1.2.0',
  },
  {
    id: 'view-options',
    title: 'Pages, outline and zoom',
    body: 'Switch between separate pages and one continuous page, open the outline of your headings, and zoom (also Ctrl+scroll).',
    target: 'view-options',
    tab: 'View',
    since: '1.2.0',
  },
  {
    id: 'shortcuts',
    title: 'Every shortcut in one place',
    body: 'Press Ctrl+/ to see all keyboard shortcuts and typing tricks.',
    target: 'shortcuts',
    tab: 'View',
    since: '1.2.0',
  },
  {
    id: 'statusbar',
    title: 'Word count and more',
    body: 'Select text to count just those words. You will also see the number of pages and reading time. Your work is backed up automatically every 30 seconds.',
    target: 'statusbar',
    since: '1.2.0',
  },
  // --- Features from 1.0 (start as seen) ---
  {
    id: 'templates',
    title: 'Templates',
    body: 'Start a résumé, letter, essay, invoice and more from a ready-made layout.',
    target: 'new',
    tab: 'File',
    since: '1.0.0',
  },
  {
    id: 'tables',
    title: 'Tables',
    body: 'Insert a table, then use the bar that appears above it to add rows and columns, merge cells or shade them. Tab moves to the next cell.',
    target: 'table',
    tab: 'Insert',
    since: '1.0.0',
  },
  {
    id: 'toc',
    title: 'Table of contents',
    body: 'Insert a table of contents that builds itself from your headings and stays up to date.',
    target: 'toc',
    tab: 'References',
    since: '1.0.0',
  },
  {
    id: 'themes',
    title: 'Themes',
    body: 'Change how Scribe looks, including a theme that follows your computer’s light or dark mode.',
    target: 'settings',
    since: '1.0.0',
  },
];

/** "1.10.0" > "1.9.2" */
export const compareVersions = (a: string, b: string): number => {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

export interface ReleaseNote {
  title: string;
  body: string;
  tutorial?: string;
}

/** Shown once after updating. Newest release first. */
export const RELEASE_NOTES: { version: string; notes: ReleaseNote[] }[] = [
  {
    version: '1.2.0',
    notes: [
      { title: 'Real pages', body: 'See your document as separate sheets, with headers, footers and page numbers. Choose the paper size, margins and orientation.', tutorial: 'page-setup' },
      { title: 'Tab indents', body: 'Tab indents the first line, nests list items and moves between table cells. New First line and Hanging buttons.', tutorial: 'indent' },
      { title: 'Never lose work', body: 'Scribe backs up your document every 30 seconds and offers it back if the app closes unexpectedly.' },
      { title: 'Find & replace, rebuilt', body: 'Highlights every match, shows “3 of 12”, match case and whole words. Ctrl+F / Ctrl+H.', tutorial: 'find' },
      { title: 'Checklists, styles and the format painter', body: 'To-do lists with tick boxes, a paragraph style box, and a brush to copy formatting.', tutorial: 'checklist' },
      { title: 'Typing help', body: 'Smart quotes, em dashes, automatic capitals and Markdown-style shortcuts. Each can be turned off in Settings.', tutorial: 'styles' },
      { title: 'Spelling suggestions', body: 'Right-click a misspelled word for suggestions or to add it to your dictionary.' },
      { title: 'Zoom, outline and word count', body: 'Zoom from 50% to 200% (Ctrl+scroll), jump around with the outline, and count the words you select.', tutorial: 'view-options' },
      { title: 'Open files your way', body: 'Recent files, drag and drop, and double-click .scribe files. Open a second document in its own window whenever you like.', tutorial: 'recent' },
      { title: 'A cleaner window', body: 'The title bar now matches your theme.' },
      { title: 'Fixes', body: 'Undo no longer creates stray page breaks or crashes, extra spaces are kept when you save or export, and fonts only list what is installed.' },
    ],
  },
];
