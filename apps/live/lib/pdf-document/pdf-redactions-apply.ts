// Tools > Redact > Apply redactions (docs/specs/035-pdf-documents/redaction-and-protection.md "Applying", "What applying
// removes"): the bake of everything made here, every redaction applied by the engine and checked, first to say what
// applying will do, then as the person chose. A redacted copy is a new PDF document beside this one, this one
// unchanged; Redact this PDF makes the result the stored file for everyone, reason `redacted`, every earlier file
// purged, the marks that left the file taking their threads. Either may also remove hidden information, the rows
// Remove hidden information ticks first.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  HiddenInformation,
  PICTURE_UNCUT,
  PdfLiveChanges,
  PdfThreads,
  replaceHearingRefusal,
  untilSaved,
  type PdfEngine,
  type PdfStoredRoom,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, type ReadPicture } from './download-pdf';
import { FLATTEN_SAVE_STEP_MS, FLATTEN_SAVE_WAIT_MS } from './pdf-flatten';
import { HIDDEN_COPY } from './pdf-hidden-information';
import type { PdfPagesDeps } from './pdf-pages-documents';

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The dialog's copy, as the spec words it; `(default)` where it is silent. */
export const REDACT_APPLY_COPY = {
  title: 'Apply redactions',
  checking: 'Checking the redactions…',
  question: (applied: number, pages: number) =>
    `Apply ${plural(applied, 'redaction')} on ${plural(pages, 'page')}?`,
  copyName: (name: string) => `${name} (redacted)`,
  copy: 'Make a redacted copy',
  copyNote: (name: string) =>
    `A new PDF, “${name} (redacted)”, beside this one. This PDF still holds what you redacted. Share the copy.`,
  inPlace: 'Redact this PDF',
  inPlaceNote:
    "The marked text and pictures are removed from this PDF for good. The earlier file, its versions and its history are deleted, for everyone. This can't be undone.",
  copies: HIDDEN_COPY.copies,
  widened: (n: number) =>
    `${plural(n, 'redaction')} ${n === 1 ? 'removes' : 'remove'} more than was marked, to be safe.`,
  alsoHidden: 'Also remove hidden information',
  applying: 'Applying…',
  none: 'This PDF has no redactions to apply.',
  unsafe: "The redactions couldn't be applied safely. Nothing was changed.",
  unsaved: "Wait until everyone's changes are saved, then apply.",
  failed: "The redactions couldn't be applied. Nothing was changed.",
  pictureUncut:
    "A cropped picture couldn't be cut to what shows, so nothing was changed. Untick Also remove hidden information to apply the redactions alone.",
  made: (name: string) => `“${name} (redacted)” made, beside this one.`,
} as const;

export type PdfRedactDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  documentName: string;
  engine: Pick<PdfEngine, 'bake' | 'applyRedactions' | 'findHidden' | 'removeHidden'>;
  /** Stores bytes as a new PDF document of that name, beside this one. */
  storeCopy: PdfPagesDeps['store'];
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, Flattening's unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** The origin this document's threads are taken with: sent as any change is, and no step of undo. */
export const PDF_REDACT_ORIGIN = Symbol('pdf-redactions-applied');

/** What applying will do, read before the person chooses; or what is said instead. */
export type RedactionsChecked =
  | {
      readonly ok: true;
      readonly applied: number;
      readonly pages: number;
      readonly widened: number;
    }
  | { readonly ok: false; readonly problem: string };

/** The two ways of applying (fork F15). */
export type RedactWay = 'copy' | 'in-place';

/** How applying ended. */
export type RedactOutcome =
  | { readonly outcome: 'copied'; readonly documentId: string }
  | { readonly outcome: 'redacted' }
  | { readonly outcome: 'refused'; readonly problem: string };

const refused = (why: string, problem: string): RedactOutcome & { outcome: 'refused' } => {
  debugLog(`[pdf] redactions-refused why=${why}`);
  return { outcome: 'refused', problem };
};

const waits = (deps: PdfRedactDeps) =>
  [deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS, deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS] as const;

/** Every redaction applied to the bake of everything made here, once the room holds it all. */
async function appliedBake(deps: PdfRedactDeps) {
  if (!(await untilSaved(deps.isSaved, ...waits(deps))))
    return refused('unsaved', REDACT_APPLY_COPY.unsaved);
  const update = PdfLiveChanges.encode(deps.doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture));
  if (!baked.ok) return refused(`bake-${baked.refusal}`, REDACT_APPLY_COPY.failed);
  const applied = await deps.engine.applyRedactions(baked.bytes);
  if (applied.ok) return applied;
  if (applied.why === 'none') return refused('none', REDACT_APPLY_COPY.none);
  return applied.why === 'text-left'
    ? refused('text-left', REDACT_APPLY_COPY.unsafe)
    : refused(applied.why, REDACT_APPLY_COPY.failed);
}

/** What applying will do: how many redactions, on how many pages, and how many remove more than was marked. */
export async function checkRedactions(deps: PdfRedactDeps): Promise<RedactionsChecked> {
  const applied = await appliedBake(deps);
  if ('outcome' in applied) return { ok: false, problem: applied.problem };
  const { applied: count, pages, widened } = applied;
  return { ok: true, applied: count, pages, widened };
}

/** `bytes` rid of the rows Remove hidden information ticks first; null where it cannot be. */
async function withoutHidden(deps: PdfRedactDeps, bytes: Uint8Array) {
  const found = await deps.engine.findHidden(bytes);
  if (!found) return null;
  return deps.engine.removeHidden(bytes, {
    kinds: HiddenInformation.ticked(found),
    marks: 'remove',
    keepTitle: true,
  });
}

/** Every redaction applied as `way` says, hidden information removed too where asked. */
export async function applyRedactionsAs(
  deps: PdfRedactDeps,
  way: RedactWay,
  alsoHidden: boolean,
): Promise<RedactOutcome> {
  const applied = await appliedBake(deps);
  if ('outcome' in applied) return applied;
  const hidden = alsoHidden ? await withoutHidden(deps, applied.bytes) : null;
  if (hidden === PICTURE_UNCUT) return refused(hidden, REDACT_APPLY_COPY.pictureUncut);
  if (alsoHidden && !hidden) return refused('hidden', REDACT_APPLY_COPY.failed);
  const bytes = hidden?.bytes ?? applied.bytes;
  if (way === 'copy') {
    const stored = await deps.storeCopy(REDACT_APPLY_COPY.copyName(deps.documentName), bytes);
    if (!stored.ok) return refused(`copy-${stored.refusal}`, REDACT_APPLY_COPY.failed);
    debugLog(`[pdf] redactions-copied applied=${applied.applied} hidden=${alsoHidden}`);
    return { outcome: 'copied', documentId: stored.documentId };
  }
  const { doc } = deps;
  // The marks that left the file take their threads; every mark where hidden information took them all.
  const gone = hidden?.kinds.includes('marks')
    ? PdfThreads.read(doc).map((thread) => thread.mark)
    : applied.markIds;
  PdfThreads.removeAll(doc, gone, PDF_REDACT_ORIGIN);
  if (!(await untilSaved(deps.isSaved, ...waits(deps))))
    return refused('unsaved', REDACT_APPLY_COPY.unsaved);
  const replaced = await replaceHearingRefusal(deps, {
    tabId: deps.tabId,
    storedFile: deps.storedFile,
    pages: deps.pages,
    reason: 'redacted',
    bytes,
    at: await PdfLiveChanges.fingerprint(doc),
  });
  if (replaced.outcome === 'stored') return { outcome: 'redacted' };
  if (replaced.outcome !== 'refused') return refused(replaced.outcome, REDACT_APPLY_COPY.failed);
  const name = replaced.refusal ?? 'unknown';
  return name === 'live_changes_moved' || name === 'stored_file_changed'
    ? refused(name, REDACT_APPLY_COPY.unsaved)
    : refused(name, REDACT_APPLY_COPY.failed);
}
