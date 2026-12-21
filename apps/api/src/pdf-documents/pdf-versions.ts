// A PDF document's versions as a versioned live tab kind (docs/specs/035-pdf-documents/version-history.md): its tables
// and caps, its restore, and what its live changes stand on: their term and the tab's stored file.
import {
  PDF_AUTO_VERSIONS_MAX,
  PDF_CHUNK_BYTES,
  PDF_NAMED_VERSIONS_MAX,
  PDF_VERSION_EVERY_MS,
  PDF_VERSION_EVERY_UPDATES,
  PDF_VERSION_KEEP_ALL_DAYS,
  PDF_VERSIONS_MAX_BYTES,
  PdfVersions,
} from '@livedoc/pdf-documents';
import type { VersionCaps, VersionedLiveTab } from '../live-versions/room-live-tab-versions';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { storedPdfTab } from './pdf-document-store';
import { currentPdfTerm, PDF_VERSION_TABLES } from './pdf-terms';

export const PDF_VERSION_CAPS: VersionCaps = {
  everyMs: PDF_VERSION_EVERY_MS,
  everyUpdates: PDF_VERSION_EVERY_UPDATES,
  keepAllDays: PDF_VERSION_KEEP_ALL_DAYS,
  autoMax: PDF_AUTO_VERSIONS_MAX,
  maxBytes: PDF_VERSIONS_MAX_BYTES,
  namedMax: PDF_NAMED_VERSIONS_MAX,
  rowBytes: PDF_CHUNK_BYTES,
};

export const PDF_VERSIONED: VersionedLiveTab = {
  kind: PDF_LIVE_TAB,
  tables: PDF_VERSION_TABLES,
  caps: PDF_VERSION_CAPS,
  // A PDF's live changes are seeded by nobody: the room's own writes on a replacement are told apart by their term.
  seedClient: null,
  restoreUpdate: (stored, snapshot) => PdfVersions.restoreUpdate(stored, snapshot),
  standing: async (env, { documentId, tabId }) => ({
    term: await currentPdfTerm(env, tabId),
    blob: (await storedPdfTab(env, documentId, tabId))?.blob ?? null,
  }),
};
