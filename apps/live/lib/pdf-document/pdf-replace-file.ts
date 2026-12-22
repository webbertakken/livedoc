// File > Replace file (docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing"): another PDF from the
// computer taken as the stored file, as `livedoc sync --take file` takes a repository's. The file is read before
// anything is replaced; where the live changes are not empty, the bake of everything made here replaces the stored
// file first, reason `budget`, so LiveDoc's side stays a previous version; then the file, reason `replaced`.
import type * as Y from 'yjs';
import { blobKeyOf, FILE_TAB_MAX_BYTES, type BlobKey } from '@livedoc/document';
import {
  isPdfBytes,
  PdfLiveChanges,
  replaceHearingRefusal,
  untilSaved,
  type PdfEngine,
  type PdfStoredRoom,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { BAKE_FAILED_COPY, bakePictures, type ReadPicture } from './download-pdf';
import { PdfCombineFilesCopy } from './pdf-combine-files';
import { FLATTEN_SAVE_STEP_MS, FLATTEN_SAVE_WAIT_MS } from './pdf-flatten';

/** What Replace file says `(default)`. */
export const PdfReplaceFileCopy = {
  notAPdf: 'Choose a PDF file.',
  tooLarge: PdfCombineFilesCopy.tooLarge,
  locked: (name: string) => `${name} is protected. Choose a PDF without a password.`,
  replacing: (name: string) => `Replacing with ${name}…`,
  replaced: (name: string) => `Replaced with ${name}. The earlier file is in version history.`,
  previousVersions: 'Previous versions',
  changed: 'This PDF changed while it was being replaced. Try again.',
  failed: BAKE_FAILED_COPY,
} as const;

export type PdfReplaceFileDeps = PdfStoredRoom & {
  tabId: string;
  /** The live changes, and the stored file they are on. */
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake' | 'fileFacts'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, Flattening's unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** The file chosen, read: its bytes and pages. */
export type PdfReplacementFile = {
  readonly name: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly pages: number;
};

/** The file read, or what is said where it cannot replace the stored file. */
export type PdfReplacementRead =
  ({ readonly ok: true } & PdfReplacementFile) | { readonly ok: false; readonly said: string };

/** A step of the replacement: done, refused because the document changed meanwhile, or failed. */
export type PdfReplaceStep<T> =
  { readonly outcome: 'done'; readonly value: T } | { readonly outcome: 'changed' | 'failed' };

const refused = (why: string, said: string): PdfReplacementRead => {
  debugLog(`[pdf] replace-file-refused why=${why}`);
  return { ok: false, said };
};

/** The file chosen read before anything is replaced: a PDF the engine reads, within LiveDoc's size, unlocked. */
export async function readReplacement(
  file: { readonly name: string; readonly size: number; readonly bytes: () => Promise<Uint8Array> },
  engine: Pick<PdfEngine, 'fileFacts'>,
): Promise<PdfReplacementRead> {
  if (file.size > FILE_TAB_MAX_BYTES)
    return refused('too-large', PdfReplaceFileCopy.tooLarge(file.name));
  const bytes = new Uint8Array(await file.bytes());
  if (!isPdfBytes(bytes)) return refused('not-a-pdf', PdfReplaceFileCopy.notAPdf);
  const facts = await engine.fileFacts(bytes, null);
  if (facts.kind === 'unreadable') return refused('unreadable', PdfReplaceFileCopy.notAPdf);
  if (facts.kind === 'locked')
    return refused(`locked-${facts.asks}`, PdfReplaceFileCopy.locked(file.name));
  return { ok: true, name: file.name, bytes, pages: facts.pages };
}

/** Whether there is anything made here to keep as a previous version before the file replaces it. */
export const holdsChanges = (deps: Pick<PdfReplaceFileDeps, 'doc'>): boolean =>
  !PdfLiveChanges.isEmpty(deps.doc);

/** How a replacement asked of the room ended, as a step. */
async function asked<T>(
  deps: PdfReplaceFileDeps,
  replacement: Parameters<typeof replaceHearingRefusal>[1],
  value: T,
): Promise<PdfReplaceStep<T>> {
  const replaced = await replaceHearingRefusal(deps, replacement);
  if (replaced.outcome === 'stored') return { outcome: 'done', value };
  const why = replaced.outcome === 'refused' ? (replaced.refusal ?? 'unknown') : replaced.outcome;
  debugLog(`[pdf] replace-file-refused why=${why} reason=${replacement.reason} tab=${deps.tabId}`);
  return why === 'live_changes_moved' || why === 'stored_file_changed' || why === 'changed'
    ? { outcome: 'changed' }
    : { outcome: 'failed' };
}

const saved = (deps: PdfReplaceFileDeps) =>
  untilSaved(
    deps.isSaved,
    deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS,
    deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS,
  );

/** The bake of everything made here made the stored file, so it stays a previous version: its key once stored. */
export async function keepLiveDocSide(deps: PdfReplaceFileDeps): Promise<PdfReplaceStep<BlobKey>> {
  if (!(await saved(deps))) {
    debugLog(`[pdf] replace-file-refused why=unsaved tab=${deps.tabId}`);
    return { outcome: 'failed' };
  }
  const update = PdfLiveChanges.encode(deps.doc);
  // Read with the update, before anything else can change the document: the changes the bake holds.
  const at = await PdfLiveChanges.fingerprint(deps.doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture));
  if (!baked.ok) {
    debugLog(`[pdf] replace-file-refused why=bake-${baked.refusal} tab=${deps.tabId}`);
    return { outcome: 'failed' };
  }
  const blob = await blobKeyOf(baked.bytes);
  const kept = await asked(
    deps,
    {
      ...{ tabId: deps.tabId, storedFile: deps.storedFile, pages: deps.pages },
      ...{ reason: 'budget', bytes: baked.bytes, at },
    },
    blob,
  );
  if (kept.outcome === 'done') debugLog(`[pdf] replace-file-kept tab=${deps.tabId}`);
  return kept;
}

/** The file chosen made the stored file, reason `replaced`, on the live changes held now. */
export async function storeReplacement(
  deps: PdfReplaceFileDeps,
  file: PdfReplacementFile,
): Promise<PdfReplaceStep<null>> {
  if (!(await saved(deps))) {
    debugLog(`[pdf] replace-file-refused why=unsaved tab=${deps.tabId}`);
    return { outcome: 'failed' };
  }
  const stored = await asked(
    deps,
    {
      ...{ tabId: deps.tabId, storedFile: deps.storedFile, pages: file.pages },
      ...{ reason: 'replaced', bytes: file.bytes, at: await PdfLiveChanges.fingerprint(deps.doc) },
    },
    null,
  );
  if (stored.outcome === 'done')
    debugLog(`[pdf] replace-file-stored pages=${file.pages} tab=${deps.tabId}`);
  return stored;
}
