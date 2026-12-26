// The text document as a live tab kind (docs/specs/034-text-documents/live-editing-and-storage.md "Storage";
// docs/specs/006-document/kinds-outside-the-canvas.md "Live state"): its Yjs updates, its tables, sizes and limits.
import {
  TEXT_DOCUMENT_CHUNK_BYTES,
  TEXT_DOCUMENT_FRAME_CHARS,
  TEXT_DOCUMENT_LOG_BYTES,
  TEXT_DOCUMENT_LOG_UPDATES,
  TEXT_DOCUMENT_MAX_CHARS,
  TEXT_DOCUMENT_MAX_STATE_BYTES,
  TextDocumentState,
  textDocumentDigest,
  textDocumentLevelAsked,
  textDocumentThreadsAlone,
} from '@livedoc/text-documents';
import { LivePast } from '@livedoc/live-updates';
import { liveTabKind } from '../live-tabs/live-tab-kind';

// live-editing-and-storage.md "Thinning": below it a state loads in a fraction of the room's memory (default).
// Safe up to about 16 MB, which loads in half of it.
export const TEXT_DOCUMENT_THIN_FROM_BYTES = 4_000_000;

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
    past: LivePast,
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
  },
  sizes: {
    chunkBytes: TEXT_DOCUMENT_CHUNK_BYTES,
    logBytes: TEXT_DOCUMENT_LOG_BYTES,
    logUpdates: TEXT_DOCUMENT_LOG_UPDATES,
    frameChars: TEXT_DOCUMENT_FRAME_CHARS,
  },
  caps: { characters: TEXT_DOCUMENT_MAX_CHARS, stateBytes: TEXT_DOCUMENT_MAX_STATE_BYTES },
});
