// File > Open's choices (docs/specs/034-text-documents/files-and-print.md "Opening"): the person's documents to open,
// narrowed by a search on their names, and whether a dropped file is one the dialog takes.
import type { DocumentSummary } from '@livedoc/api-schema';

/** Every document but `leaveOut` (none when null), newest first. */
export function openTargets(
  documents: readonly DocumentSummary[],
  leaveOut: string | null,
): DocumentSummary[] {
  return documents.filter((d) => d.id !== leaveOut).sort((a, b) => b.savedAt - a.savedAt);
}

/** The targets whose names hold the search, ignoring case and the spaces around it. */
export function matchOpenTargets(
  targets: readonly DocumentSummary[],
  query: string,
): readonly DocumentSummary[] {
  const wanted = query.trim().toLowerCase();
  return wanted === '' ? targets : targets.filter((d) => d.name.toLowerCase().includes(wanted));
}

/** Whether a file is one an input's `accept` takes: by its extension, else its type. */
export function fileAccepted(accept: string, file: File): boolean {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .some((entry) =>
      entry.startsWith('.') ? name.endsWith(entry) : entry !== '' && entry === type,
    );
}

/** The day a document was last saved, as the locale writes a date. */
export function savedDay(savedAt: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(savedAt);
}
