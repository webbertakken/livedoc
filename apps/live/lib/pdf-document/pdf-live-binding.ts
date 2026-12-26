// The live changes of an open PDF document as its surface holds them (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "The live model"): one Yjs document, bound to wherever its changes are kept. The
// surface reads marks from it and makes changes in it; what binds it sends and receives.
import type { LiveTabStop } from '@/lib/live-tab/live-tab-room-types';
import type { LiveTabPast } from '@/lib/live-tab/live-tab-settling';
import type * as Y from 'yjs';
import { PdfLiveChanges, type UnconfirmedChange } from '@livedoc/pdf-documents';
import type { OfficeSaveStatusSource } from '@/components/office/office-save-status';
import type { PdfStateRead } from '@/lib/api/pdf-documents';

export type PdfLiveBinding = {
  doc: Y.Doc;
  /** Stop sending and receiving. */
  close: () => void;
  /** What the title row's save status reads; null for a session that saves nothing. */
  saveStatus: OfficeSaveStatusSource | null;
  /** Stop for good, keeping nothing in this browser of what was not confirmed ("Limits"). */
  discard: () => Promise<void>;
  /** Listen for a change made here, or the client id it is under, being refused where it is kept ("Limits"). */
  onRefused: (listener: (why: LiveTabStop) => void) => () => void;
  /** For the binding opened next, once one was refused: every change made here, to settle on the state as it is. */
  past?: () => LiveTabPast;
  /**
   * Listen for the stored file these changes are on being replaced ("Replacing the stored file"): the changes then
   * stand on a file the tab no longer names, and the surface opens the new one.
   */
  onMoved: (listener: () => void) => () => void;
  /** Whether where the changes are kept holds every change made here. */
  isSaved: () => boolean;
  /**
   * What was made here and is not yet confirmed where the changes are kept ("A change carried across a
   * replacement"): read before the binding is let go, and made again on the new stored file's changes.
   */
  unconfirmed: () => readonly UnconfirmedChange[];
  /** The unconfirmed changes of a local copy left behind that was made on another stored file. */
  left: readonly UnconfirmedChange[];
};

/** Binds the state a surface read to where its changes are kept. Rejects when it cannot. */
export type BindPdfLiveChanges = (
  read: PdfStateRead,
  // The binding this one takes over from, one of whose changes the room refused.
  past?: LiveTabPast,
) => Promise<PdfLiveBinding>;

/** The state as a live document bound to nothing: what is changed in it stays in this surface. For tests, and a version
 * shown read-only (pdf-version.ts). */
export const unboundPdfLiveChanges: BindPdfLiveChanges = async (read) => ({
  doc: PdfLiveChanges.load([read.update]),
  close: () => {},
  discard: async () => {},
  saveStatus: null,
  onRefused: () => () => {},
  onMoved: () => () => {},
  isSaved: () => true,
  unconfirmed: () => [],
  left: [],
});
