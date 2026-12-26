// Whether an update to a PDF document's live changes writes its comment threads and nothing else
// (docs/specs/006-document/locked-tabs.md "What a lock leaves").
import { changesThreadsAlone } from '@livedoc/live-updates';
import { PdfLiveChanges } from './live-changes';

/**
 * `tabBlob`: the stored file the tab names. A state that names no file yet may name that one, as the first change to a
 * PDF does whatever it is.
 */
export function pdfThreadsAlone(
  stored: readonly Uint8Array[],
  update: Uint8Array,
  tabBlob: string | null,
): boolean | 'unreadable' {
  const doc = PdfLiveChanges.load(stored);
  const named = doc.getMap<unknown>('stored');
  const wasNamed = named.size > 0;
  return changesThreadsAlone(
    doc,
    update,
    'threads',
    (root) =>
      root === 'stored' &&
      !wasNamed &&
      named.size === 2 &&
      PdfLiveChanges.stored(doc)?.blob === tabBlob,
  );
}
