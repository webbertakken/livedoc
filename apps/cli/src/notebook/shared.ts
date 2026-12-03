// What both of `notebook import`'s paths share (docs/specs/020-import-export/remarkable-import.md "The CLI door",
// "Notes on a board"): refusals by name, the notebook's dates as the api takes them, and the words a changeset leaves.
import { VerbRefusal } from '@livedoc/agent-verbs';
import { isDocumentDate } from '@livedoc/api-schema';
import { editedSinceImportCopy, type RmNotebook } from '@livedoc/remarkable';

/** What a changeset says in a document's history. */
export const SUMMARY = 'reMarkable import';

const EDITED_HINT = 'run again with --replace-edited, or --as-new';

export const refuse = (status: number, code: string, message: string, hint: string) =>
  new VerbRefusal({ status, code, message, hint });

export const docPath = (id: string) => `/documents/${encodeURIComponent(id)}`;

/** The notebook's dates as the api takes them: a modified date always (the origin needs one), created no later. */
export function datesOf(notebook: RmNotebook, now: number) {
  const valid = (ms: number | undefined) => (isDocumentDate(ms, now) ? ms : undefined);
  const modifiedAt = valid(notebook.modifiedAt) ?? valid(notebook.createdAt) ?? now;
  const createdAt = Math.min(valid(notebook.createdAt) ?? modifiedAt, modifiedAt);
  return { createdAt, modifiedAt };
}

/** Edited in LiveDoc since the last import: exit 5, each tab a candidate `<tabId> <name>`. */
export function editedRefusal(tabs: readonly { tabId: string; name: string }[]): VerbRefusal {
  return new VerbRefusal({
    status: 409,
    code: 'edited-since-import',
    message: editedSinceImportCopy(tabs.map((t) => t.name)),
    lines: tabs.map((t) => `${t.tabId} ${t.name}`),
    hint: EDITED_HINT,
  });
}
