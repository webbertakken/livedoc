// A PDF document's live changes as a replacement of its stored file leaves them (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "Replacing the stored file", "Flattening here replaces the stored file"): one rule for
// both homes, the room and This Browser; and as restoring a version of an earlier term leaves them
// (version-history.md "Restoring a version").
import * as Y from 'yjs';
import { PDF_ROOTS, PdfLiveChanges, type PdfStored } from './live-changes';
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

  /**
   * The live changes a restored version stands on: every root of the version as it read, the file it names among
   * them, and the comment threads of `current`, which a restore never changes.
   */
  restoredOn: (current: Y.Doc, version: Y.Doc): Y.Doc => {
    const state = PdfLiveChanges.load();
    state.transact(() => {
      for (const root of PDF_ROOTS)
        if (root !== 'threads') copyMap(version.getMap(root), state.getMap(root));
    });
    PdfThreads.copy(current, state, null);
    return state;
  },
} as const;

/** A Yjs value made again, whole, for another document: a map or array entry by entry, a text by its string. */
function copied(value: unknown): unknown {
  if (value instanceof Y.Map) {
    const map = new Y.Map<unknown>();
    for (const [key, entry] of value) map.set(key, copied(entry));
    return map;
  }
  if (value instanceof Y.Array) {
    const array = new Y.Array<unknown>();
    array.push(value.toArray().map(copied));
    return array;
  }
  if (value instanceof Y.Text) return new Y.Text(value.toJSON());
  return value;
}

function copyMap(from: Y.Map<unknown>, to: Y.Map<unknown>): void {
  for (const [key, value] of from) to.set(key, copied(value));
}
