// A text document's versions as a versioned live tab kind (docs/specs/034-text-documents/live-editing-and-storage.md
// "Versions"): its tables and caps, its seed, and its restore; its state is never replaced, so it keeps one term.
import {
  galleryImagesAtVersions,
  restoreUpdate,
  TEXT_DOCUMENT_AUTO_VERSIONS_MAX,
  TEXT_DOCUMENT_CHUNK_BYTES,
  TEXT_DOCUMENT_NAMED_VERSIONS_MAX,
  TEXT_DOCUMENT_SEED_CLIENT,
  TEXT_DOCUMENT_VERSION_EVERY_MS,
  TEXT_DOCUMENT_VERSION_EVERY_UPDATES,
  TEXT_DOCUMENT_VERSION_KEEP_ALL_DAYS,
  TEXT_DOCUMENT_VERSIONS_MAX_BYTES,
} from '@livedoc/text-documents';
import type { VersionCaps, VersionedLiveTab } from '../live-versions/room-live-tab-versions';
import type { HoldingVersions } from '../live-versions/version-holds';
import { storedUpdates } from '../live-tabs/live-tab-store';
import { TEXT_DOCUMENT_LIVE_TAB } from './text-document-live-tab';

export const TEXT_DOCUMENT_VERSION_CAPS: VersionCaps = {
  everyMs: TEXT_DOCUMENT_VERSION_EVERY_MS,
  everyUpdates: TEXT_DOCUMENT_VERSION_EVERY_UPDATES,
  keepAllDays: TEXT_DOCUMENT_VERSION_KEEP_ALL_DAYS,
  autoMax: TEXT_DOCUMENT_AUTO_VERSIONS_MAX,
  maxBytes: TEXT_DOCUMENT_VERSIONS_MAX_BYTES,
  namedMax: TEXT_DOCUMENT_NAMED_VERSIONS_MAX,
  rowBytes: TEXT_DOCUMENT_CHUNK_BYTES,
};

export const TEXT_DOCUMENT_VERSIONED: VersionedLiveTab = {
  kind: TEXT_DOCUMENT_LIVE_TAB,
  tables: {
    versions: 'text_document_versions',
    clients: 'text_document_clients',
    pendingDeletions: 'text_document_pending_deletions',
    lastEdits: 'text_document_last_edits',
  },
  caps: TEXT_DOCUMENT_VERSION_CAPS,
  seedClient: TEXT_DOCUMENT_SEED_CLIENT,
  restoreUpdate,
  standing: async () => ({ term: 0, blob: null }),
};

/** What its versions hold: the gallery images each shows. */
export const TEXT_DOCUMENT_VERSION_HOLDS: HoldingVersions = {
  tag: TEXT_DOCUMENT_LIVE_TAB.tag,
  tables: TEXT_DOCUMENT_VERSIONED.tables,
  statesOf: (env, tabId) => storedUpdates(env, TEXT_DOCUMENT_LIVE_TAB, tabId),
  holdsAt: galleryImagesAtVersions,
};
