// Tools > Protect > Remove hidden information (docs/specs/035-pdf-documents/redaction-and-protection.md "Removing
// hidden information", "Its dialog"): the bake of everything made here searched by the engine, then, once the person
// chose, baked again, rid of what was ticked, written whole and made the stored file for everyone, reason
// `hidden-removed`, every earlier file purged. Marks removed take this document's comment threads with them; marks
// flattened keep theirs, as Flattening does.
import {
  HIDDEN_LEFT,
  HiddenInformation,
  PICTURE_UNCUT,
  PdfLiveChanges,
  PdfThreads,
  type HiddenFound,
  type HiddenKind,
  type HiddenRemoval,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakeSaved, savedHere, storeRewrite, type PdfRewriteDeps } from './pdf-rewrite';

/** The dialog's copy (default), as the spec words it. */
export const HIDDEN_COPY = {
  title: 'Remove hidden information',
  finding: 'Looking for hidden information…',
  none: 'None found',
  noneRead: 'None found on the pages that could be read',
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

/** The file written still held something of what was ticked, so it was not kept. */
export const HIDDEN_STILL_LEFT =
  "Some hidden information couldn't be removed, so nothing was changed. Untick hidden text and other data to remove the rest.";

/** Each row's name and what removing it does, as the table says them. */
export const HIDDEN_ROWS: Readonly<
  Record<HiddenKind, { readonly name: string; readonly does: string }>
> = {
  metadata: {
    name: 'Metadata: properties, XMP, the producing program, where and when photographs were taken',
    does: 'Emptied, but the title where you keep it.',
  },
  marks: {
    name: 'Marks and comments, with their authors and dates',
    does: 'Removed, or flattened.',
  },
  fieldValues: { name: 'Field values, and field data stored for import', does: 'Emptied.' },
  embeddedFiles: {
    name: 'Embedded files, pinned files, and files that a page or a drawing carries',
    does: 'Removed.',
  },
  scripts: { name: 'Scripts and actions', does: 'Removed.' },
  hiddenLayers: {
    name: 'Hidden PDF layers',
    does: 'Removed with their content; shown layers flattened.',
  },
  hiddenText: {
    name: 'Hidden text: invisible, in the colour behind it, tiny, off the page, under a picture or shape',
    does: 'Removed.',
  },
  recognisedText: { name: 'Recognised text of a scan', does: 'Removed; kept unless ticked.' },
  croppedContent: {
    name: 'Cropped-off content, pictures that do not show, and the hidden parts of cropped pictures',
    does: 'Removed.',
  },
  earlierSaves: {
    name: 'Content of earlier saves, comments in the page code, and data nothing leads to',
    does: 'Always removed: the file is rewritten whole.',
  },
  overlapping: {
    name: 'Overlapping objects',
    does: 'Listed only, for you to look at: this text still shows in part under something, so it stays.',
  },
  privateData: {
    name: 'Drawings no page uses, thumbnails, private data of other software',
    does: 'Removed.',
  },
  links: { name: 'Links', does: 'Removed where ticked.' },
  otherData: { name: 'Other data LiveDoc does not know', does: 'Removed.' },
  accessibility: {
    name: 'Accessibility text that repeats hidden words',
    does: 'Stays: screen readers read it aloud. Change it in the program that made the PDF.',
  },
  unread: {
    name: 'Pages that could not be read to the end',
    does: 'What these pages hide may not be listed, and stays.',
  },
};

/** How many a row found, and what removing does; that none was, only as far as the file was read. */
export function rowText(found: HiddenFound, kind: HiddenKind): string {
  const { count, pages } = found[kind];
  const { does } = HIDDEN_ROWS[kind];
  if (count === 0) {
    // What is always removed is not looked for in every place it may be.
    if (HiddenInformation.always(kind)) return does;
    return `${found.unread.count > 0 ? HIDDEN_COPY.noneRead : HIDDEN_COPY.none}.`;
  }
  const named = HiddenInformation.pagesNamed({ count, pages });
  const where = pagesText(named.pages, named.more);
  return `${count} found. ${where ? `${where}. ` : ''}${does}`;
}

/** "On page 2", "On pages 1, 3 and 4", "… and 6 more": the pages named, from one. */
export function pagesText(pages: readonly number[], more: number): string | null {
  if (pages.length === 0) return null;
  const listed =
    pages.length === 1
      ? `On page ${pages[0]}`
      : `On pages ${pages.slice(0, -1).join(', ')} and ${pages[pages.length - 1]}`;
  return more > 0 ? `${listed}, and ${more} more` : listed;
}

export type PdfHiddenDeps = PdfRewriteDeps & {
  engine: Pick<PdfEngine, 'bake' | 'findHidden' | 'removeHidden'>;
};

/** The origin this document's threads are taken or marked with: sent as any change is, and no step of undo. */
export const PDF_HIDDEN_ORIGIN = Symbol('pdf-hidden-information');

/** How a removal ended. */
export type HiddenOutcome = 'removed' | 'changed' | 'picture-uncut' | 'hidden-left' | 'failed';

/** Logs why a search or a removal failed; answers nothing, for the caller to say. */
const failed = (why: string): null => {
  debugLog(`[pdf] hidden-failed why=${why}`);
  return null;
};

/** The bake of everything made here, once the room holds it all; null where it cannot be made. */
async function bakeAll(deps: PdfHiddenDeps): Promise<Uint8Array<ArrayBuffer> | null> {
  const baked = await bakeSaved(deps);
  return baked.ok ? baked.bytes : failed(baked.why);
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
  if (removed === PICTURE_UNCUT || removed === HIDDEN_LEFT) {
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
  if (!(await savedHere(deps))) {
    failed('unsaved');
    return 'failed';
  }
  const stored = await storeRewrite(deps, {
    reason: 'hidden-removed',
    bytes: removed.bytes,
    at: await PdfLiveChanges.fingerprint(doc),
  });
  if (stored.outcome === 'stored') return 'removed';
  if (!stored.refused) {
    failed(stored.why);
    return 'failed';
  }
  debugLog(`[pdf] hidden-refused name=${stored.why} tab=${deps.tabId}`);
  return stored.outcome;
}
