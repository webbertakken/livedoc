// A PDF document's live changes as a replacement of its stored file leaves them (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "Replacing the stored file", "Flattening here replaces the stored file"): one rule for
// both homes, the room and This Browser.
import type * as Y from 'yjs';
import { PdfLiveChanges, type PdfStored } from './live-changes';
import { PdfThreads } from './threads';

export const PdfStoredReplacement = {
  /**
   * The live changes standing on the new file: its name and its pages, and the comment threads of `before`, kept
   * whole by their marks' ids, which the new file names its marks by. A bake wrote those threads into the new file,
   * which then holds them (comments.md "A bake over a file LiveDoc wrote"); a thread whose mark was flattened is none
   * of them (document-tools.md "Flattening").
   */
  stateOn: (before: Y.Doc, file: Pick<PdfStored, 'blob' | 'pages'>): Y.Doc => {
    const state = PdfLiveChanges.load();
    const holdsThreads = PdfThreads.read(before).some((thread) => !thread.flattened);
    PdfLiveChanges.setStored(state, {
      blob: file.blob,
      pages: file.pages,
      ...(holdsThreads ? { holdsThreads } : {}),
    });
    PdfThreads.copy(before, state, null);
    return state;
  },
} as const;
