// What a PDF document's versions hold outside its live changes (docs/specs/006-document/blob-store.md "Holds and
// retention"): the blobs each names besides its stored file, read from the live changes of the term it was taken in.
import { PdfVersions } from '@livedoc/pdf-documents';
import { storedUpdates } from '../live-tabs/live-tab-store';
import type { HoldingVersions } from '../live-versions/version-holds';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { currentPdfTerm, keptPdfChanges, PDF_VERSION_TABLES } from './pdf-terms';

export const PDF_VERSION_HOLDS: HoldingVersions = {
  tag: PDF_LIVE_TAB.tag,
  tables: PDF_VERSION_TABLES,
  statesOf: async (env, tabId, term) => {
    if (term === (await currentPdfTerm(env, tabId))) return storedUpdates(env, PDF_LIVE_TAB, tabId);
    const kept = await keptPdfChanges(env, tabId, term);
    return kept && [kept];
  },
  holdsAt: (stored, versions) => versions.map((version) => PdfVersions.blobKeysAt(stored, version)),
};
