// A bookmark's row menu in the Bookmarks tab (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks":
// Rename, Set destination, Delete), as the office shell's context entries, offered in Editing. Set destination is
// left out for a bookmark that runs another action.
import type { OfficeEntry } from '@/lib/office/office-catalogue';

export const BOOKMARK_RENAME = 'pdf-bookmark-rename';
export const BOOKMARK_SET_DESTINATION = 'pdf-bookmark-set-destination';
export const BOOKMARK_DELETE = 'pdf-bookmark-delete';

const item = (id: string, label: string): OfficeEntry => ({
  kind: 'item',
  id,
  label,
  level: 'edit',
  status: 'built',
});

/** The menu of a bookmark: Set destination only where it leads to a place, or nowhere. */
export const pdfBookmarkMenu = (takesDestination: boolean): readonly OfficeEntry[] => [
  item(BOOKMARK_RENAME, 'Rename'),
  ...(takesDestination ? [item(BOOKMARK_SET_DESTINATION, 'Set destination')] : []),
  item(BOOKMARK_DELETE, 'Delete'),
];

export const PDF_BOOKMARK_COPY = {
  add: 'Add bookmark',
  addFirst: 'Add a bookmark',
  more: 'More actions for',
  title: 'Bookmark title',
  set: (page: string) => `Bookmark set to ${page.charAt(0).toLowerCase()}${page.slice(1)}.`,
  deleteTitle: 'Delete bookmark',
  deleteAsk: (title: string, under: number) =>
    `Delete “${title}” and the ${under === 1 ? 'bookmark' : `${under} bookmarks`} under it?`,
  delete: 'Delete',
} as const;
