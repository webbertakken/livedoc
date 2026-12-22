// A PDF opened before its workspace is there to open it (docs/specs/035-pdf-documents/performance.md "The first
// pages"; opening.md "While it opens"): the engine starts at once, beside the reads of the live changes and of the
// stored file, and the file is opened in it. What there is to show is told as soon as it is known; the workspace then
// takes over what is under way through the reads every surface is given, each part once, and from then on reads
// afresh. An engine that stopped meanwhile is not handed over, and one nobody took is ended here.
import type { PageInfo, PdfOpened } from '@livedoc/pdf-documents';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfDocumentDeps, PdfFileRead } from './pdf-document-deps';
import type { PdfEngineClient, PdfEngineStop } from './pdf-engine-client';

/** Why the first pages show nothing: a live change stands on the file, a password, a refusal, or a read that failed. */
export type PdfNothingEarly = 'changed' | 'locked' | 'refused' | 'unread';

export type PdfEarlyPages =
  | {
      readonly shown: true;
      readonly pages: readonly PageInfo[];
      readonly engine: PdfEngineClient;
    }
  | { readonly shown: false; readonly why: PdfNothingEarly };

export type PdfEarlyOpen = {
  /** What the workspace reads the PDF through. */
  readonly deps: PdfDocumentDeps;
  /** What there is to show before it; never rejects. */
  readonly pages: Promise<PdfEarlyPages>;
  /** Ends what nobody took. */
  readonly end: () => void;
};

/** The bytes of an update that holds nothing: no client, nothing deleted. */
const NO_CHANGE_BYTES = 2;

/** Whether the live changes are none at all, read from their size: the first pages load none of the changes' code. */
export const holdsNoChange = (update: Uint8Array): boolean => update.byteLength <= NO_CHANGE_BYTES;

export function pdfEarlyOpen(scope: PdfDocumentScope, reads: PdfDocumentDeps): PdfEarlyOpen {
  let ended = false;
  let taken = false;
  // Who hears that the engine stopped: nobody until it is taken.
  let told: (reason: PdfEngineStop) => void = () => {};
  const engine = reads.startEngine((reason) => told(reason));
  // An engine starts on its first call: asked what it holds, it fetches its binary while the file is still read.
  void engine.heldBytes();

  const state = reads.loadState(scope);
  const file = state.then(async ({ storedFile }) => {
    const bytes = await reads.readBlob(scope, storedFile);
    if (ended) return null;
    const read = bytes.byteLength;
    return { of: storedFile, bytes: read, opened: engine.open(bytes) };
  });

  const nothing = (why: PdfNothingEarly): PdfEarlyPages => ({ shown: false, why });
  const outcome = (opened: PdfOpened): PdfEarlyPages => {
    if (opened.ok) return { shown: true, pages: opened.pages, engine };
    return nothing(opened.needsPassword ? 'locked' : 'refused');
  };
  const toShow = async (): Promise<PdfEarlyPages> => {
    try {
      if (!holdsNoChange((await state).update)) return nothing('changed');
      const read = await file;
      return read ? outcome(await read.opened) : nothing('unread');
    } catch {
      // The workspace meets the same failure, and says it.
      return nothing('unread');
    }
  };
  // Heard here too, so a read that fails with nobody waiting on it is no unhandled rejection.
  file.catch(() => {});

  const dropped = (reason: 'stopped' | 'unused') =>
    debugLog(`[pdf] early-open-dropped reason=${reason}`);

  let stateTaken = false;
  let fileAsked = false;
  const deps: PdfDocumentDeps = {
    ...reads,
    loadState: (where) => {
      if (stateTaken) return reads.loadState(where);
      stateTaken = true;
      return state;
    },
    readFile: async (where, key): Promise<PdfFileRead> => {
      const first = !fileAsked;
      fileAsked = true;
      const read = first ? await file : null;
      if (!read || read.of !== key) return reads.readFile(where, key);
      if (engine.stopped) {
        dropped('stopped');
        return reads.readFile(where, key);
      }
      return {
        bytes: read.bytes,
        open: (onStopped) => {
          taken = true;
          told = onStopped;
          return { engine, opened: read.opened };
        },
      };
    },
  };

  return {
    deps,
    pages: toShow(),
    end: () => {
      ended = true;
      if (taken) return;
      dropped('unused');
      engine.terminate();
    },
  };
}
