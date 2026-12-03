// A notebook's document name (docs/specs/020-import-export/remarkable-import.md "Documents"): its visible name,
// collapsed and capped like any document name; a blank one is "reMarkable notebook, 29 Nov 2026" after its created
// date, or "reMarkable notebook" without one.
import { truncateName } from '@livedoc/document';

export const UNTITLED_NOTEBOOK_NAME = 'reMarkable notebook';

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function notebookDocumentName(visibleName: string, createdAt: number | undefined): string {
  const name = truncateName(visibleName);
  if (name) return name;
  return createdAt === undefined
    ? UNTITLED_NOTEBOOK_NAME
    : `${UNTITLED_NOTEBOOK_NAME}, ${DATE_FORMAT.format(new Date(createdAt))}`;
}
