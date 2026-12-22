// Tools > Protect > Remove hidden information (docs/specs/035-pdf-documents/redaction-and-protection.md "Removing
// hidden information", "Its dialog"): the bake of everything made here searched by the engine, then, once the person
// chose, baked again, rid of what was ticked, written whole and made the stored file for everyone, reason
// `hidden-removed`, every earlier file purged. Marks removed take this document's comment threads with them; marks
// flattened keep theirs, as Flattening does.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  PICTURE_UNCUT,
  PdfLiveChanges,
  PdfThreads,
  replaceHearingRefusal,
  untilSaved,
  type HiddenFound,
  type HiddenKind,
  type HiddenRemoval,
  type PdfEngine,
  type PdfStoredRoom,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, type ReadPicture } from './download-pdf';
import { FLATTEN_SAVE_STEP_MS, FLATTEN_SAVE_WAIT_MS } from './pdf-flatten';

/** The dialog's copy (default), as the spec words it. */
export const HIDDEN_COPY = {
  title: 'Remove hidden information',
  finding: 'Looking for hidden information…',
  none: 'None found',
  remove: 'Remove',
  flatten: 'Flatten',
  keepTitle: 'Keep the title',
  marksChoice: 'Marks and comments are',
  consequence:
    "What is ticked is removed from this PDF for good. The earlier file, its versions and its history are deleted, for everyone. This can't be undone.",
  copies:
    'Copies made before now, and files already downloaded or synced, still hold the removed content.',
  removing: 'Removing…',
} as const;

/** The room refused because the document changed since the bake. */
export const HIDDEN_CHANGED =
  'This PDF changed while hidden information was being removed. Try again.';

/** A picture could not be cut to what shows, so nothing was removed. */
export const HIDDEN_PICTURE_UNCUT =
  "A cropped picture couldn't be cut to what shows, so nothing was removed. Untick cropped-off content to remove the rest.";

/** Each row's name and what removing it does, as the table says them. */
export const HIDDEN_ROWS: Readonly<
  Record<HiddenKind, { readonly name: string; readonly does: string }>
> = {
  metadata: {
    name: 'Metadata: properties, XMP, the producing program',
    does: 'Emptied, but the title where you keep it.',
  },
  marks: {
    name: 'Marks and comments, with their authors and dates',
    does: 'Removed, or flattened.',
  },
  fieldValues: { name: 'Field values, and field data stored for import', does: 'Emptied.' },
  embeddedFiles: { name: 'Embedded files and pinned files', does: 'Removed.' },
  scripts: { name: 'Scripts and actions', does: 'Removed.' },
  hiddenLayers: {
    name: 'Hidden PDF layers',
    does: 'Removed with their content; shown layers flattened.',
  },
  hiddenText: {
    name: 'Hidden text: invisible, white on white, off the page, under a picture',
    does: 'Removed.',
  },
  recognisedText: { name: 'Recognised text of a scan', does: 'Removed; kept unless ticked.' },
  croppedContent: {
    name: 'Cropped-off content, and the hidden parts of cropped pictures',
    does: 'Removed.',
  },
  earlierSaves: {
    name: "Content of earlier saves still in the file's bytes",
    does: 'Removed: the file is rewritten whole.',
  },
  overlapping: { name: 'Overlapping objects', does: 'Listed only, for you to look at.' },
  privateData: {
    name: 'Unreferenced data, thumbnails, private data of other software',
    does: 'Removed.',
  },
  links: { name: 'Links', does: 'Removed where ticked.' },
};

/** "3 found", or that none was. */
export const foundText = (count: number): string =>
  count > 0 ? `${count} found` : HIDDEN_COPY.none;

/** "On page 2", "On pages 1, 3 and 4", "… and 6 more": the pages named, from one. */
export function pagesText(pages: readonly number[], more: number): string | null {
  if (pages.length === 0) return null;
  const listed =
    pages.length === 1
      ? `On page ${pages[0]}`
      : `On pages ${pages.slice(0, -1).join(', ')} and ${pages[pages.length - 1]}`;
  return more > 0 ? `${listed}, and ${more} more` : listed;
}

export type PdfHiddenDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake' | 'findHidden' | 'removeHidden'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, Flattening's unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** The origin this document's threads are taken or marked with: sent as any change is, and no step of undo. */
export const PDF_HIDDEN_ORIGIN = Symbol('pdf-hidden-information');

/** How a removal ended. */
export type HiddenOutcome = 'removed' | 'changed' | 'picture-uncut' | 'failed';

/** Logs why a search or a removal failed; answers nothing, for the caller to say. */
const failed = (why: string): null => {
  debugLog(`[pdf] hidden-failed why=${why}`);
  return null;
};

/** The bake of everything made here, once the room holds it all; null where it cannot be made. */
async function bakeAll(deps: PdfHiddenDeps): Promise<Uint8Array<ArrayBuffer> | null> {
  const waitMs = deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS;
  const stepMs = deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS;
  if (!(await untilSaved(deps.isSaved, waitMs, stepMs))) return failed('unsaved');
  const update = PdfLiveChanges.encode(deps.doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture));
  return baked.ok ? baked.bytes : failed(`bake-${baked.refusal}`);
}

/** What the bake of everything made here holds that a reader does not see; null where it cannot be read. */
export async function findHiddenInformation(deps: PdfHiddenDeps): Promise<HiddenFound | null> {
  const baked = await bakeAll(deps);
  return baked ? ((await deps.engine.findHidden(baked)) ?? failed('unread')) : null;
}

/** The rows ticked taken away, and the result made the stored file. */
export async function removeHiddenInformation(
  deps: PdfHiddenDeps,
  removal: HiddenRemoval,
): Promise<HiddenOutcome> {
  const baked = await bakeAll(deps);
  if (!baked) return 'failed';
  const removed = await deps.engine.removeHidden(baked, removal);
  if (!removed) {
    failed('unwritten');
    return 'failed';
  }
  if (removed === PICTURE_UNCUT) {
    failed(removed);
    return removed;
  }
  const { doc } = deps;
  if (removal.kinds.has('marks')) {
    if (removal.marks === 'flatten')
      PdfThreads.markFlattened(doc, removed.flattened, PDF_HIDDEN_ORIGIN);
    else
      PdfThreads.removeAll(
        doc,
        PdfThreads.read(doc).map((thread) => thread.mark),
        PDF_HIDDEN_ORIGIN,
      );
  }
  const waitMs = deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS;
  const stepMs = deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS;
  if (!(await untilSaved(deps.isSaved, waitMs, stepMs))) {
    failed('unsaved');
    return 'failed';
  }
  const replaced = await replaceHearingRefusal(deps, {
    tabId: deps.tabId,
    storedFile: deps.storedFile,
    pages: deps.pages,
    reason: 'hidden-removed',
    bytes: removed.bytes,
    at: await PdfLiveChanges.fingerprint(doc),
  });
  if (replaced.outcome === 'stored') return 'removed';
  if (replaced.outcome !== 'refused') {
    failed(replaced.outcome);
    return 'failed';
  }
  debugLog(`[pdf] hidden-refused name=${replaced.refusal ?? 'unknown'} tab=${deps.tabId}`);
  return replaced.refusal === 'live_changes_moved' || replaced.refusal === 'stored_file_changed'
    ? 'changed'
    : 'failed';
}
