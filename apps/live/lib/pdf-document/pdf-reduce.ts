// Tools > Reduce file size (docs/specs/035-pdf-documents/document-tools.md "Reducing file size", "The dialog"): the
// bake of everything made here rewritten smaller by a preset, shown before it is kept; Keep asks the room to make it
// the stored file, for everyone (saving.md "When the stored file is replaced"), on the live changes the bake holds.
import type { PdfEngine, ReducePreset, ReduceSettings } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { pdfSizeText } from './pdf-pill';
import { bakeSaved, storeRewrite, type PdfRewriteDeps } from './pdf-rewrite';

/** The dialog's title (default). */
export const REDUCE_TITLE = 'Reduce file size';

/** The presets built, in the order listed, each with what it does and what it costs (default). */
export const REDUCE_PRESETS: readonly {
  readonly preset: ReducePreset;
  readonly name: string;
  readonly does: string;
  readonly costs: string;
}[] = [
  {
    preset: 'light',
    name: 'Light',
    does: "Compresses what isn't compressed and removes unused and duplicate parts.",
    costs: 'Nothing you can see changes.',
  },
  {
    preset: 'balanced',
    name: 'Balanced',
    does: 'Light, and makes pictures above 150 dpi 150 dpi, photographs JPEG.',
    costs: 'Pictures may look softer close up.',
  },
  {
    preset: 'smallest',
    name: 'Smallest',
    does: "Balanced at 96 dpi and lower quality; cuts fonts to the letters used, and removes thumbnails, other programs' private data and unused named destinations.",
    costs:
      'Pictures may look soft. Links from other files to a place in this one may stop working.',
  },
  {
    preset: 'advanced',
    name: 'Advanced',
    does: 'Choose what is made smaller and what is removed.',
    costs: 'What it costs depends on what you choose.',
  },
];

/** What the primary says while a rewrite is under way (default). */
export const REDUCING_COPY = 'Reducing…';

/** A rewrite no smaller than the stored file (default). */
export const NOT_SMALLER = 'This PDF is already as small as this setting makes it.';

/** The room refused because the document changed since the rewrite (default). */
export const REDUCE_CHANGED = 'This PDF changed while it was being reduced. Try again.';

/** The result: the stored file's size, then the rewrite's, as the title row's pill gives them. */
export const reducedText = (before: number, after: number): string =>
  `${pdfSizeText(before)} becomes ${pdfSizeText(after)}.`;

export type PdfReduceDeps = PdfRewriteDeps & {
  /** The stored file's bytes, as the title row's pill gives them. */
  storedBytes: number;
  engine: Pick<PdfEngine, 'bake' | 'reduceSize'>;
};

/** A rewrite made: smaller, to keep or throw away, or no smaller; or none, where it could not be made. */
export type ReduceAttempt =
  | {
      readonly outcome: 'smaller';
      readonly preset: ReducePreset;
      readonly before: number;
      readonly after: number;
      readonly bytes: Uint8Array<ArrayBuffer>;
      /** The fingerprint of the live changes the rewrite holds. */
      readonly at: string;
    }
  | { readonly outcome: 'not-smaller'; readonly before: number; readonly after: number }
  | { readonly outcome: 'failed' };

export type KeepOutcome = 'kept' | 'changed' | 'failed';

const failed = (why: string): { readonly outcome: 'failed' } => {
  debugLog('[pdf] reduce-failed', why);
  return { outcome: 'failed' };
};

/** The stored file with every change made here, rewritten as `settings` ask; nothing is replaced yet. */
export async function reduceStoredFile(
  deps: PdfReduceDeps,
  settings: ReduceSettings,
): Promise<ReduceAttempt> {
  const { preset } = settings;
  const baked = await bakeSaved(deps);
  if (!baked.ok) return failed(baked.why);
  const reduced = await deps.engine.reduceSize(baked.bytes, settings);
  if (!reduced) return failed('engine');
  const before = deps.storedBytes;
  const after = reduced.bytes.length;
  if (after >= before) {
    debugLog(`[pdf] reduce-not-smaller before=${before} after=${after} preset=${preset}`);
    return { outcome: 'not-smaller', before, after };
  }
  return { outcome: 'smaller', preset, before, after, bytes: reduced.bytes, at: baked.at };
}

/** Keep: the rewrite made the stored file, unless the document changed since it was made. */
export async function keepReduced(
  deps: PdfReduceDeps,
  attempt: Extract<ReduceAttempt, { outcome: 'smaller' }>,
): Promise<KeepOutcome> {
  const stored = await storeRewrite(deps, {
    reason: 'reduced',
    bytes: attempt.bytes,
    at: attempt.at,
  });
  if (stored.outcome === 'stored') {
    debugLog(`[pdf] reduce-kept before=${attempt.before} after=${attempt.after}`);
    return 'kept';
  }
  if (!stored.refused) {
    failed(stored.why);
    return 'failed';
  }
  debugLog(`[pdf] reduce-refused name=${stored.why} tab=${deps.tabId}`);
  return stored.outcome;
}
