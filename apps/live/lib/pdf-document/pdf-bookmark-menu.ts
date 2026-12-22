// A bookmark's row menu in the Bookmarks tab (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks":
// Rename, Set destination, Set web address…, Look…, Move up, Move down, Indent, Outdent, Delete), as the office shell's context entries, offered
// in Editing. Set destination and Set web address… are left out for a bookmark that runs another action; a move with nowhere to go is dimmed.
import type { BookmarkMove } from '@livedoc/pdf-documents';
import type { OfficeEntry } from '@/lib/office/office-catalogue';

export const BOOKMARK_RENAME = 'pdf-bookmark-rename';
export const BOOKMARK_SET_DESTINATION = 'pdf-bookmark-set-destination';
export const BOOKMARK_SET_ADDRESS = 'pdf-bookmark-set-address';
export const BOOKMARK_DELETE = 'pdf-bookmark-delete';
export const BOOKMARK_LOOK = 'pdf-bookmark-look';
export const BOOKMARK_MOVE_UP = 'pdf-bookmark-move-up';
export const BOOKMARK_MOVE_DOWN = 'pdf-bookmark-move-down';
export const BOOKMARK_INDENT = 'pdf-bookmark-indent';
export const BOOKMARK_OUTDENT = 'pdf-bookmark-outdent';

/** Each move's menu item, and the key that makes it with ⌥ (Alt) held in the tree. */
export const BOOKMARK_MOVES: readonly {
  readonly move: BookmarkMove;
  readonly id: string;
  readonly label: string;
  readonly key: string;
}[] = [
  { move: 'up', id: BOOKMARK_MOVE_UP, label: 'Move up', key: 'ArrowUp' },
  { move: 'down', id: BOOKMARK_MOVE_DOWN, label: 'Move down', key: 'ArrowDown' },
  { move: 'indent', id: BOOKMARK_INDENT, label: 'Indent', key: 'ArrowRight' },
  { move: 'outdent', id: BOOKMARK_OUTDENT, label: 'Outdent', key: 'ArrowLeft' },
];

const item = (id: string, label: string): OfficeEntry => ({
  kind: 'item',
  id,
  label,
  level: 'edit',
  status: 'built',
});

/** The menu of a bookmark: Set destination and Set web address… only where it leads to a place, an address or nowhere. */
export const pdfBookmarkMenu = (takesDestination: boolean): readonly OfficeEntry[] => [
  item(BOOKMARK_RENAME, 'Rename'),
  ...(takesDestination
    ? [
        item(BOOKMARK_SET_DESTINATION, 'Set destination'),
        item(BOOKMARK_SET_ADDRESS, 'Set web address…'),
      ]
    : []),
  item(BOOKMARK_LOOK, 'Look…'),
  { kind: 'separator' },
  ...BOOKMARK_MOVES.map(({ id, label }) => item(id, label)),
  { kind: 'separator' },
  item(BOOKMARK_DELETE, 'Delete'),
];

export const PDF_BOOKMARK_COPY = {
  add: 'Add bookmark',
  addFirst: 'Add a bookmark',
  expandAll: 'Expand all',
  collapseAll: 'Collapse all',
  more: 'More actions for',
  title: 'Bookmark title',
  set: (page: string) => `Bookmark set to ${page.charAt(0).toLowerCase()}${page.slice(1)}.`,
  addressTitle: 'Bookmark web address',
  address: 'Web address',
  addressSet: (address: string) => `Bookmark set to ${address}.`,
  lookTitle: 'Bookmark look',
  bold: 'Bold',
  italic: 'Italic',
  colour: 'Colour',
  automatic: 'Automatic',
  apply: 'Apply',
  colourOf: (word: string) => `Colour: ${word}`,
  deleteTitle: 'Delete bookmark',
  deleteAsk: (title: string, under: number) =>
    `Delete “${title}” and the ${under === 1 ? 'bookmark' : `${under} bookmarks`} under it?`,
  delete: 'Delete',
} as const;
