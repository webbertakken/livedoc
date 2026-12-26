// This browser's copies of text document edits the room has not confirmed (docs/specs/034-text-documents/
// live-editing-and-storage.md "The local copy"): the text document's own database of them, kept as every live tab
// kind's copies are.
import {
  LIVE_TAB_COPY_DATABASES,
  liveTabCopies,
  type CopyKey,
  type LiveTabCopy,
  type LiveTabCopyStore,
} from '@/lib/live-tab/live-tab-copies';

export type { CopyKey };
export type TextDocumentCopy = LiveTabCopy;
export type TextDocumentCopyStore = LiveTabCopyStore;

/** The copies of the person at this browser: an account's, or null for its guest. */
export const textDocumentCopies = (account: string | null): TextDocumentCopyStore =>
  liveTabCopies(LIVE_TAB_COPY_DATABASES.textDocument, account);
