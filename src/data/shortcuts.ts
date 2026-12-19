/**
 * Every keyboard shortcut in one place: the key handler, tooltips and the
 * Ctrl+/ cheat sheet all read from here so they can never disagree.
 * Keys are written for Windows/Linux ("Ctrl"); shown as ⌘ on macOS.
 */

export const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

export type ShortcutId =
  | 'new' | 'newWindow' | 'open' | 'save' | 'saveAs' | 'print' | 'find' | 'replace'
  | 'undo' | 'redo' | 'bold' | 'italic' | 'underline' | 'strikethrough' | 'link' | 'clearFormatting'
  | 'alignLeft' | 'alignCenter' | 'alignRight' | 'alignJustify'
  | 'numberedList' | 'bulletedList' | 'checklist' | 'indent' | 'outdent'
  | 'normalText' | 'heading1' | 'heading2' | 'heading3'
  | 'zoomIn' | 'zoomOut' | 'zoomReset' | 'shortcuts' | 'superscript' | 'subscript' | 'pageBreak';

export interface Shortcut {
  id: ShortcutId;
  /** Display form, e.g. "Ctrl+Shift+7". */
  keys: string;
  label: string;
  group: 'File' | 'Editing' | 'Text' | 'Paragraph' | 'View';
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'new', keys: 'Ctrl+N', label: 'New document', group: 'File' },
  { id: 'newWindow', keys: 'Ctrl+Shift+N', label: 'New window', group: 'File' },
  { id: 'open', keys: 'Ctrl+O', label: 'Open', group: 'File' },
  { id: 'save', keys: 'Ctrl+S', label: 'Save', group: 'File' },
  { id: 'saveAs', keys: 'Ctrl+Shift+S', label: 'Save as', group: 'File' },
  { id: 'print', keys: 'Ctrl+P', label: 'Print', group: 'File' },

  { id: 'undo', keys: 'Ctrl+Z', label: 'Undo', group: 'Editing' },
  { id: 'redo', keys: 'Ctrl+Y', label: 'Redo (also Ctrl+Shift+Z)', group: 'Editing' },
  { id: 'find', keys: 'Ctrl+F', label: 'Find', group: 'Editing' },
  { id: 'replace', keys: 'Ctrl+H', label: 'Find and replace', group: 'Editing' },
  { id: 'link', keys: 'Ctrl+K', label: 'Insert link', group: 'Editing' },
  { id: 'pageBreak', keys: 'Ctrl+Enter', label: 'Page break', group: 'Editing' },

  { id: 'bold', keys: 'Ctrl+B', label: 'Bold', group: 'Text' },
  { id: 'italic', keys: 'Ctrl+I', label: 'Italic', group: 'Text' },
  { id: 'underline', keys: 'Ctrl+U', label: 'Underline', group: 'Text' },
  { id: 'strikethrough', keys: 'Alt+Shift+5', label: 'Strikethrough', group: 'Text' },
  { id: 'superscript', keys: 'Ctrl+.', label: 'Superscript', group: 'Text' },
  { id: 'subscript', keys: 'Ctrl+,', label: 'Subscript', group: 'Text' },
  { id: 'clearFormatting', keys: 'Ctrl+\\', label: 'Clear formatting', group: 'Text' },

  { id: 'normalText', keys: 'Ctrl+Alt+0', label: 'Normal text', group: 'Paragraph' },
  { id: 'heading1', keys: 'Ctrl+Alt+1', label: 'Heading 1', group: 'Paragraph' },
  { id: 'heading2', keys: 'Ctrl+Alt+2', label: 'Heading 2', group: 'Paragraph' },
  { id: 'heading3', keys: 'Ctrl+Alt+3', label: 'Heading 3', group: 'Paragraph' },
  { id: 'alignLeft', keys: 'Ctrl+L', label: 'Align left', group: 'Paragraph' },
  { id: 'alignCenter', keys: 'Ctrl+E', label: 'Center', group: 'Paragraph' },
  { id: 'alignRight', keys: 'Ctrl+R', label: 'Align right', group: 'Paragraph' },
  { id: 'alignJustify', keys: 'Ctrl+J', label: 'Justify', group: 'Paragraph' },
  { id: 'numberedList', keys: 'Ctrl+Shift+7', label: 'Numbered list', group: 'Paragraph' },
  { id: 'bulletedList', keys: 'Ctrl+Shift+8', label: 'Bulleted list', group: 'Paragraph' },
  { id: 'checklist', keys: 'Ctrl+Shift+9', label: 'Checklist', group: 'Paragraph' },
  { id: 'indent', keys: 'Ctrl+]', label: 'Increase indent', group: 'Paragraph' },
  { id: 'outdent', keys: 'Ctrl+[', label: 'Decrease indent', group: 'Paragraph' },

  { id: 'zoomIn', keys: 'Ctrl+=', label: 'Zoom in (or Ctrl+scroll)', group: 'View' },
  { id: 'zoomOut', keys: 'Ctrl+-', label: 'Zoom out', group: 'View' },
  { id: 'zoomReset', keys: 'Ctrl+0', label: 'Zoom to 100%', group: 'View' },
  { id: 'shortcuts', keys: 'Ctrl+/', label: 'Keyboard shortcuts', group: 'View' },
];

/** Typing tricks shown in the cheat sheet (not key combos). */
export const TYPING_TIPS: { keys: string; label: string }[] = [
  { keys: 'Tab', label: 'Indent the first line · nest a list item · next table cell' },
  { keys: 'Shift+Tab', label: 'Undo the indent · lift a list item · previous table cell' },
  { keys: '# ␣  ## ␣  ### ␣', label: 'Heading 1 / 2 / 3' },
  { keys: '- ␣  or  * ␣', label: 'Bulleted list' },
  { keys: '1. ␣', label: 'Numbered list' },
  { keys: '[] ␣', label: 'Checklist' },
  { keys: '> ␣', label: 'Quote' },
  { keys: '--- Enter', label: 'Horizontal line' },
  { keys: '--', label: 'Em dash —' },
  { keys: '(c) (tm) -> ...', label: '© ™ → …' },
];

const BY_ID = new Map(SHORTCUTS.map(s => [s.id, s]));

/** "Ctrl+B" on Windows/Linux, "⌘B" on macOS. */
export const displayKeys = (keys: string): string =>
  isMac
    ? keys.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧')
    : keys;

export const shortcutText = (id: ShortcutId): string => {
  const s = BY_ID.get(id);
  return s ? displayKeys(s.keys) : '';
};

/** Tooltip text: "Bold (Ctrl+B)". */
export const withShortcut = (label: string, id?: ShortcutId): string =>
  id && BY_ID.has(id) ? `${label} (${shortcutText(id)})` : label;

/** Match a keyboard event to a shortcut id. */
export const matchShortcut = (e: KeyboardEvent): ShortcutId | null => {
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const code = e.code;
  if (!mod) {
    if (e.altKey && e.shiftKey && code === 'Digit5') return 'strikethrough';
    return null;
  }
  if (e.altKey && !e.shiftKey) {
    if (code === 'Digit0' || code === 'Numpad0') return 'normalText';
    if (code === 'Digit1' || code === 'Numpad1') return 'heading1';
    if (code === 'Digit2' || code === 'Numpad2') return 'heading2';
    if (code === 'Digit3' || code === 'Numpad3') return 'heading3';
    return null;
  }
  if (e.altKey) return null;
  if (e.shiftKey) {
    switch (code) {
      case 'KeyN': return 'newWindow';
      case 'KeyS': return 'saveAs';
      case 'KeyZ': return 'redo';
      case 'Digit7': return 'numberedList';
      case 'Digit8': return 'bulletedList';
      case 'Digit9': return 'checklist';
      default: return null;
    }
  }
  switch (code) {
    case 'KeyN': return 'new';
    case 'KeyO': return 'open';
    case 'KeyS': return 'save';
    case 'KeyP': return 'print';
    case 'KeyF': return 'find';
    case 'KeyH': return 'replace';
    case 'KeyZ': return 'undo';
    case 'KeyY': return 'redo';
    case 'KeyB': return 'bold';
    case 'KeyI': return 'italic';
    case 'KeyU': return 'underline';
    case 'KeyK': return 'link';
    case 'KeyL': return 'alignLeft';
    case 'KeyE': return 'alignCenter';
    case 'KeyR': return 'alignRight';
    case 'KeyJ': return 'alignJustify';
    case 'Backslash': return 'clearFormatting';
    case 'BracketRight': return 'indent';
    case 'BracketLeft': return 'outdent';
    case 'Period': return 'superscript';
    case 'Comma': return 'subscript';
    case 'Equal':
    case 'NumpadAdd': return 'zoomIn';
    case 'Minus':
    case 'NumpadSubtract': return 'zoomOut';
    case 'Digit0':
    case 'Numpad0': return 'zoomReset';
    case 'Slash': return 'shortcuts';
    case 'Enter': return 'pageBreak';
    default: return null;
  }
};
