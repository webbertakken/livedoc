// The text document as a live tab kind (docs/specs/034-text-documents/live-editing-and-storage.md "Storage";
// docs/specs/006-document/kinds-outside-the-canvas.md "Live state"): its Yjs updates, its tables, sizes and limits.
import {
  TEXT_DOCUMENT_CHUNK_BYTES,
  TEXT_DOCUMENT_FRAME_CHARS,
  TEXT_DOCUMENT_LOG_BYTES,
  TEXT_DOCUMENT_LOG_UPDATES,
  TEXT_DOCUMENT_MAX_CHARS,
  TEXT_DOCUMENT_MAX_STATE_BYTES,
  TextDocumentPast,
  TextDocumentState,
  textDocumentDigest,
  textDocumentLevelAsked,
  textDocumentThreadsAlone,
} from '@livedoc/text-documents';
import { liveTabKind } from '../live-tabs/live-tab-kind';

// live-editing-and-storage.md "Thinning": below it a state loads in a fraction of the room's memory (default).
// Safe up to about 16 MB, which loads in half of it.
export const TEXT_DOCUMENT_THIN_FROM_BYTES = 4_000_000;
/** A room resets near 20 MB of state: past this once thinned, old versions go. Safe range 6 to 16 MB. */
export const TEXT_DOCUMENT_TRIM_FROM_BYTES = 10_000_000;
/** What a trim brings the state to, so the next one is far off. Safe range: under the size it starts at. */
export const TEXT_DOCUMENT_TRIM_TO_BYTES = 8_000_000;
/** What versions' text keeps over a document heavier than that by itself. Safe range 0 to 4 MB. */
export const TEXT_DOCUMENT_TRIM_KEEPS_BYTES = 2_000_000;

export const TEXT_DOCUMENT_LIVE_TAB = liveTabKind({
  tabKind: 'text-document',
  frame: 'text-document',
  tag: '[text-document]',
  threads: { anchor: 'text', log: 'text-threads' },
  // review.md "Share roles": as Google's, whose version history asks edit access.
  versions: { seenFrom: 'edit' },
  tables: {
    updates: 'text_document_updates',
    chunks: 'text_document_chunks',
    digest: 'text_document_digest',
  },
  writers: 'text_document_clients',
  state: {
    past: TextDocumentPast,
    merge: (updates) => TextDocumentState.merge(updates),
    decodes: (update) => TextDocumentState.decodes(update),
    insertedCharacters: (update) => TextDocumentState.insertedCharacters(update),
    digest: (updates) => textDocumentDigest(TextDocumentState.loadStanding(updates)),
    everWritten: (updates) => TextDocumentState.everWritten(updates),
    placedImages: (update) => TextDocumentState.galleryImagesWritten(update),
    // review.md "How a comment is kept": a Participant's update is judged by what it touches, its own comments alone.
    asks: (stored, update, _tab, sender) => textDocumentLevelAsked(stored, update, sender.adderKey),
    threadsAlone: (stored, update) => textDocumentThreadsAlone(stored, update),
  },
  thinning: {
    fromBytes: TEXT_DOCUMENT_THIN_FROM_BYTES,
    versions: 'text_document_versions',
    windows: 'text_document_notice_baselines',
    trim: {
      fromBytes: TEXT_DOCUMENT_TRIM_FROM_BYTES,
      toBytes: TEXT_DOCUMENT_TRIM_TO_BYTES,
      keepsBytes: TEXT_DOCUMENT_TRIM_KEEPS_BYTES,
      rowBytes: TEXT_DOCUMENT_CHUNK_BYTES,
    },
  },
  sizes: {
    chunkBytes: TEXT_DOCUMENT_CHUNK_BYTES,
    logBytes: TEXT_DOCUMENT_LOG_BYTES,
    logUpdates: TEXT_DOCUMENT_LOG_UPDATES,
    frameChars: TEXT_DOCUMENT_FRAME_CHARS,
  },
  caps: { characters: TEXT_DOCUMENT_MAX_CHARS, stateBytes: TEXT_DOCUMENT_MAX_STATE_BYTES },
});
