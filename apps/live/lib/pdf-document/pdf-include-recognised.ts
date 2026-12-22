// Tools > Include recognised text (docs/specs/035-pdf-documents/scans.md "Writing it into the file"): the bake, which
// writes every page's recognised words as invisible text, made the stored file, for everyone (saving.md "When the
// stored file is replaced"), on the live changes the bake holds.
import { debugLog } from '@/lib/debug-log';
import { recognisedPagesOf } from './download-pdf';
import { bakeSaved, storeRewrite, type PdfRewriteDeps } from './pdf-rewrite';

/** The dialog's title, its sentence, and what its primary says while it runs (default). */
export const INCLUDE_RECOGNISED_TITLE = 'Include recognised text';
export const INCLUDE_RECOGNISED_COPY =
  "The recognised words are written into this PDF as invisible text, for everyone who opens it. Undo can't take this back.";
export const INCLUDING_COPY = 'Including…';

/** The item's note where no page holds recognised words (default). */
export const NO_RECOGNISED_TEXT = 'No page has recognised text.';

/** The room refused because the document changed meanwhile (default). */
export const INCLUDE_RECOGNISED_CHANGED =
  'This PDF changed while its recognised text was being included. Try again.';

export type IncludeRecognisedOutcome = 'included' | 'none' | 'changed' | 'failed';

/** Bakes the live changes, recognised words included, and asks the room to make the bake the stored file. */
export async function includeRecognisedText(
  deps: PdfRewriteDeps,
): Promise<IncludeRecognisedOutcome> {
  const pages = recognisedPagesOf(deps.doc);
  if (pages === 0) return 'none';
  const failed = (why: string): IncludeRecognisedOutcome => {
    debugLog('[pdf] recognised-include-failed', why);
    return 'failed';
  };
  const baked = await bakeSaved(deps);
  if (!baked.ok) return failed(baked.why);
  const stored = await storeRewrite(deps, {
    reason: 'recognised',
    bytes: baked.bytes,
    at: baked.at,
  });
  if (stored.outcome === 'stored') {
    debugLog(`[pdf] recognised-included pages=${pages}`);
    return 'included';
  }
  if (!stored.refused) return failed(stored.why);
  debugLog(`[pdf] recognised-include-refused name=${stored.why} tab=${deps.tabId}`);
  return stored.outcome;
}
