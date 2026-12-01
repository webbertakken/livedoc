// A text document in This Browser (docs/specs/034-text-documents/live-editing-and-storage.md "A text document in This
// Browser"): the binding every live tab kind has there (live-tab-local-binding.ts), with what the text document
// declares of its own. No room; its state is read from its offline record, and saved there TEXT_DOCUMENT_LOCAL_SAVE_MS
// after an edit and at once when the page is hidden or the tab closes, a parting copy first, since a browser does not
// finish a save begun as its page goes. Browser tabs on the same text document pass each edit to each other on a
// BroadcastChannel, so both stay live.
import {
  TEXT_DOCUMENT_LOCAL_SAVE_MS,
  TEXT_DOCUMENT_SAVE_RETRY_MS,
  TextDocumentState,
} from '@livedoc/text-documents';
import {
  openLiveTabLocal,
  type LiveTabLocalBinding,
  type LiveTabLocalDeps,
  type LiveTabLocalKind,
} from '@/lib/live-tab/live-tab-local-binding';

export const TEXT_DOCUMENT_CHANNEL = 'livedoc-text-document';

const TEXT_DOCUMENT_LOCAL_TAB: LiveTabLocalKind = {
  tag: '[text-document]',
  channel: TEXT_DOCUMENT_CHANNEL,
  saveMs: TEXT_DOCUMENT_LOCAL_SAVE_MS,
  retryMs: TEXT_DOCUMENT_SAVE_RETRY_MS,
  load: (updates) => TextDocumentState.load(updates),
};

export type LocalYjsDeps = LiveTabLocalDeps;

/** Read the stored state (and any parting copy left behind), then keep it saved. Rejects when it cannot be read. */
export const openLocalYjs = (deps: LocalYjsDeps): Promise<LiveTabLocalBinding> =>
  openLiveTabLocal(TEXT_DOCUMENT_LOCAL_TAB, deps);
