// "Last edit was …" in the save status's details (docs/specs/034-text-documents/editing-surface.md "The title row"):
// how long ago the tab's newest edit was stored, in British English, and who sent it, "Someone" where the room
// recorded no one.
import type { TextDocumentLastEditDto } from '@livedoc/api-schema';
import { lastEditAgo } from '@/lib/office/edit-ago';
import { VERSION_SOMEONE } from '@/lib/office/office-version-list';

/** "Last edit was 5 minutes ago by Ada". */
export const lastEditWords = (edit: TextDocumentLastEditDto, now: number): string =>
  `Last edit was ${lastEditAgo(edit.at, now)} by ${edit.editor.name ?? VERSION_SOMEONE}`;
