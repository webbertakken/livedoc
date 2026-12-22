// A PDF document's keyboard shortcuts (docs/specs/035-pdf-documents/keyboard-shortcuts.md), as the office shell's
// registry. The shell's own rows (the tool finder, the menus' access keys, the shortcuts dialog) and the two modes a
// PDF shares with a text document keep the text document's keys, so one habit serves both kinds
// (editing-modes.md "Switching"). The tools' single keys are the surface's own: they must not fire in a text field.
import type { ShortcutRow } from '@/lib/office/shortcut-registry';
import { TEXT_DOCUMENT_SHORTCUTS } from '@/lib/text-document/text-document-shortcuts';
import { BOOKMARK_MOVES } from './pdf-bookmark-menu';
import {
  DOCUMENT_PROPERTIES,
  PAGES_INSERT_PDF,
  COPY,
  DARK_PAGES,
  INSERT_COMMENT,
  PAGES_DELETE,
  INSERT_BOOKMARK,
  PAGES_INSERT_BLANK,
  FIND,
  FULL_SCREEN,
  GO_TO_NEXT_VIEW,
  GO_TO_PREVIOUS_VIEW,
  PRINT,
  READ_MODE,
  SELECT_ALL,
  SHOW_MARKS,
} from './pdf-menus';
import { PANEL_COMMENTS } from './pdf-panel-specs';

/** Clear the comments panel's filters (keyboard-shortcuts.md "Selections, marks and comments"): no menu item's. */
export const CLEAR_COMMENT_FILTERS = 'clear-comment-filters';

/** Find's next and previous result: no menu item's, the surface binds them under these ids. */
export const FIND_NEXT = 'find-next';
export const FIND_PREVIOUS = 'find-previous';

const SHARED = new Set([
  'undo',
  'redo',
  'tool-finder',
  'show-common-keyboard-shortcuts',
  'file-menu',
  'edit-menu',
  'view-menu',
  'insert-menu',
  'format-menu',
  'tools-menu',
  'help-menu',
  'switch-to-editing',
  'switch-to-viewing',
  // See version history (version-history.md "The mode"): a text document's ⌘⌥⇧H.
  'open-revision-history',
  // A text box's formats (editing-text.md "Formatting"): a text document's keys, so one habit serves both.
  'bold',
  'italicize',
  'underline',
  'strikethrough',
  'superscript',
  'subscript',
  'increase-font-size',
  'decrease-font-size',
  'left-align',
  'center-align',
  'right-align',
  'justify',
]);

const MODES = 'Editing modes';
const READING_GROUP = 'Reading';

const reading = (id: string, action: string, pc: string, mac: string): ShortcutRow => ({
  id,
  group: READING_GROUP,
  action,
  keys: { pc, mac, chromeos: pc },
  status: 'built',
});

/** The keys a page is read by (keyboard-shortcuts.md "Reading"). The ones bound to a menu item share its id; the plain
 *  keys are the pages' own, heard there and never in a field, so their rows only list them (`PDF_PAGE_KEYS`). */
const READING: readonly ShortcutRow[] = [
  reading('scroll-keys', 'Scroll up, down', 'Up or Down', 'Up or Down'),
  reading(
    'screen-keys',
    'Previous screen, next screen',
    'PgUp or Shift+Space or PgDn or Space',
    'PgUp or Shift+Space or PgDn or Space',
  ),
  reading('page-keys', 'Previous page, next page', 'Left or Right', 'Left or Right'),
  reading('end-keys', 'First page, last page', 'Home or End', 'Home or End'),
  reading('go-to-page', 'Go to page', 'Ctrl+Alt+G', '⌘+Option+G'),
  // File > Properties: the browser's own ⌘D bookmarks the page, so the surface's binding comes first.
  reading(DOCUMENT_PROPERTIES, 'Properties', 'Ctrl+D', '⌘+D'),
  reading(FIND, 'Find', 'Ctrl+F', '⌘+F'),
  // Bound while the find field is open with results (usePdfFind.ts): Enter and ⇧Enter step in the field itself.
  reading(FIND_NEXT, 'Next result', 'Ctrl+G', '⌘+G'),
  reading(FIND_PREVIOUS, 'Previous result', 'Ctrl+Shift+G', '⌘+Shift+G'),
  // Heard by the surface outside a field, so a field's own ⌥← stays its own; with nowhere to go, the browser's.
  {
    ...reading(GO_TO_PREVIOUS_VIEW, 'Previous view', 'Alt+Left', 'Option+Left'),
    status: 'surface',
  },
  { ...reading(GO_TO_NEXT_VIEW, 'Next view', 'Alt+Right', 'Option+Right'), status: 'surface' },
  reading('zoom-in', 'Zoom in', 'Ctrl+Plus', '⌘+Plus'),
  reading('zoom-out', 'Zoom out', 'Ctrl+-', '⌘+-'),
  reading('zoom-actual-size', 'Actual size', 'Ctrl+1', '⌘+1'),
  reading('zoom-fit-page', 'Fit page', 'Ctrl+0', '⌘+0'),
  reading('zoom-fit-width', 'Fit width', 'Ctrl+2', '⌘+2'),
  reading('rotate-view-clockwise', 'Rotate view clockwise', 'Ctrl+Shift+Plus', '⌘+Shift+Plus'),
  reading(
    'rotate-view-counterclockwise',
    'Rotate view counterclockwise',
    'Ctrl+Shift+-',
    '⌘+Shift+-',
  ),
  // ⌘⌥H hides apps on a Mac, and ⌃⌥L locks a Linux screen, before a page hears either.
  reading(READ_MODE, 'Read mode', 'Ctrl+Alt+R', '⌘+Option+R'),
  reading(FULL_SCREEN, 'Full screen', 'Ctrl+Alt+F', '⌘+Option+F'),
  // ⌥⌘D shows and hides a Mac's Dock before a page hears it.
  reading(DARK_PAGES, 'Dark pages on and off', 'Ctrl+Alt+N', '⌘+Option+N'),
  reading(SHOW_MARKS, 'Show or hide marks', 'Ctrl+Shift+8', '⌘+Shift+8'),
];

/** Not a menu item's: the surface binds it under this id (keyboard-shortcuts.md "Panels"). */
export const OPEN_LEFT_PANEL = 'open-left-panel';

/** The panels' keys (keyboard-shortcuts.md "Panels"); ⌘⇧F5, Acrobat's, is the browser's reload. */
const PANELS: readonly ShortcutRow[] = [
  {
    id: OPEN_LEFT_PANEL,
    group: 'Panels',
    action: 'Open the left panel and focus it',
    keys: { pc: 'Ctrl+Alt+Shift+T', mac: '⌘+Option+Shift+T', chromeos: 'Ctrl+Alt+Shift+T' },
    status: 'built',
  },
  {
    id: PANEL_COMMENTS,
    group: 'Panels',
    action: 'The comments panel',
    keys: { pc: 'Ctrl+Alt+Shift+A', mac: '⌘+Option+Shift+A', chromeos: 'Ctrl+Alt+Shift+A' },
    status: 'built',
  },
  // A bookmark's moves (document-tools.md "Changing bookmarks"): heard by the Bookmarks tree itself, in Editing.
  ...BOOKMARK_MOVES.map(({ id, label, key }): ShortcutRow => {
    const arrow = key.replace('Arrow', '');
    return {
      id,
      group: 'Panels',
      action: `${label} a bookmark`,
      keys: { pc: `Alt+${arrow}`, mac: `Option+${arrow}`, chromeos: `Alt+${arrow}` },
      status: 'surface',
    };
  }),
];

/** Copy and Select all (keyboard-shortcuts.md "Selections, marks and comments"): the surface hears them itself, ⌘C
 *  outside a field with text selected and ⌘A on the pages, so a field keeps its own. */
const SELECTIONS: readonly ShortcutRow[] = [
  {
    id: COPY,
    group: 'Selections, marks and comments',
    action: 'Copy',
    keys: { pc: 'Ctrl+C', mac: '⌘+C', chromeos: 'Ctrl+C' },
    status: 'surface',
  },
  {
    id: SELECT_ALL,
    group: 'Selections, marks and comments',
    action: 'Select all',
    keys: { pc: 'Ctrl+A', mac: '⌘+A', chromeos: 'Ctrl+A' },
    status: 'surface',
  },
  {
    id: INSERT_COMMENT,
    group: 'Selections, marks and comments',
    action: 'Comment on the selection',
    keys: { pc: 'Ctrl+Alt+M', mac: '⌘+Option+M', chromeos: 'Ctrl+Alt+M' },
    status: 'built',
  },
  {
    id: CLEAR_COMMENT_FILTERS,
    group: 'Selections, marks and comments',
    action: "Clear the comments panel's filters",
    keys: { pc: 'Ctrl+8', mac: '⌘+8', chromeos: 'Ctrl+8' },
    status: 'built',
  },
];

/** The pages' keys (keyboard-shortcuts.md "Tools"): Editing's, bound to the Pages menu's items. */
const PAGES: readonly ShortcutRow[] = [
  {
    id: PAGES_DELETE,
    group: 'Pages',
    action: 'Delete pages',
    keys: { pc: 'Ctrl+Shift+D', mac: '⌘+Shift+D', chromeos: 'Ctrl+Shift+D' },
    status: 'built',
  },
  {
    id: PAGES_INSERT_BLANK,
    group: 'Pages',
    action: 'Insert blank page',
    keys: { pc: 'Ctrl+Alt+B', mac: '⌘+Option+B', chromeos: 'Ctrl+Alt+B' },
    status: 'built',
  },
  {
    id: PAGES_INSERT_PDF,
    group: 'Pages',
    action: 'Insert pages from a PDF',
    // ⌘⌥I and Ctrl+Shift+I open the browser's developer tools before a page hears them.
    keys: { pc: 'Ctrl+Alt+I', mac: '⌘+Shift+I', chromeos: 'Ctrl+Alt+I' },
    status: 'built',
  },
  {
    id: INSERT_BOOKMARK,
    group: 'Pages',
    action: 'Add a bookmark',
    keys: { pc: 'Ctrl+Shift+B', mac: '⌘+Shift+B', chromeos: 'Ctrl+Shift+B' },
    status: 'built',
  },
];

/** Print (keyboard-shortcuts.md "Reading"): the surface hears ⌘P itself, so a file that asks not to be printed says so
 *  and the browser never prints LiveDoc's page. */
const PRINTING: ShortcutRow = {
  id: PRINT,
  group: READING_GROUP,
  action: 'Print',
  keys: { pc: 'Ctrl+P', mac: '⌘+P', chromeos: 'Ctrl+P' },
  status: 'surface',
};

export const PDF_SHORTCUTS: readonly ShortcutRow[] = [
  ...TEXT_DOCUMENT_SHORTCUTS.filter((row) => SHARED.has(row.id)).map((row) =>
    row.id.startsWith('switch-to-') ? { ...row, group: MODES } : row,
  ),
  {
    id: 'switch-to-reviewing',
    group: MODES,
    action: 'Switch to reviewing',
    keys: {
      pc: 'Ctrl+Alt+Shift+X',
      mac: '⌘+Option+Shift+X',
      chromeos: 'Ctrl+Alt+Shift+X',
    },
    status: 'built',
  },
  // The Pages menu, which a text document has none of (keyboard-shortcuts.md "Rules").
  {
    id: 'pages-menu',
    group: 'Menus',
    action: 'Pages menu',
    keys: {
      pc: 'Alt+P (Chrome) or Alt+Shift+P (other browsers)',
      mac: 'Ctrl+Option+P',
      chromeos: 'Alt+P',
    },
    status: 'built',
  },
  ...READING,
  PRINTING,
  ...PANELS,
  ...SELECTIONS,
  ...PAGES,
];

/** The tools' own keys, heard on the pages and never in a text field ("Tools"). */
export const PDF_TOOL_KEYS = {
  select: 'v',
  hand: 'h',
  zoom: 'z',
  highlight: 'u',
  drawing: 'd',
  text: 'x',
  stamp: 'k',
  // (default) Sign: Acrobat gives it none (keyboard-shortcuts.md "Tools").
  sign: 'g',
  cloud: 'q',
  note: 's',
  // With ⇧: Highlight fields (keyboard-shortcuts.md "Fields").
  highlightFields: 'l',
  // With ⇧: Mark for redaction (keyboard-shortcuts.md "Tools"), Editing's.
  redact: 'y',
} as const;

/** The pages' own plain keys (keyboard-shortcuts.md "Reading"), by `KeyboardEvent.key`. */
export const PDF_PAGE_KEYS = {
  previousPage: 'ArrowLeft',
  nextPage: 'ArrowRight',
  firstPage: 'Home',
  lastPage: 'End',
} as const;

/**
 * A key of one character with neither ⌘, ⌃ nor ⌥ held, ⇧ or not: what Settings > Keyboard turns off ("Rules", as WCAG
 * 2.1.4 asks). Space is no such key: it only scrolls, or drags with the pointer.
 */
export const isSingleKey = (event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>) =>
  event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey;
