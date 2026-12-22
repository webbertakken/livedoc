// A page's content scaled in the stored file (docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's
// content"): Resize's Scale to fit, and the page shrunk to make room for a header and footer set, which is written over
// it in the same file (document-tools.md "Shrinking the page to make room"). A rewrite as Flatten is: everything made
// here is saved and baked first, and the room is asked to make the result the stored file for everyone.
import {
  HeaderFooter,
  PageScale,
  PdfChange,
  PdfLiveChanges,
  type HeaderFooterSet,
  type PageBoxesRead,
  type PageInfo,
  type PageScaled,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { BAKE_FAILED_COPY } from './download-pdf';
import { PdfHeaderFooterCopy } from './pdf-header-footer';
import { bakeSaved, storeRewrite, type PdfRewriteDeps } from './pdf-rewrite';

export type PdfScaleDeps = PdfRewriteDeps & {
  engine: Pick<PdfEngine, 'bake' | 'scalePages' | 'pageBoxes'>;
};

export type PdfScaleOutcome = 'scaled' | 'changed' | 'failed';

/** What a person is told of a scaling that did not replace the file (default). */
export const SCALE_SAID: Readonly<Record<Exclude<PdfScaleOutcome, 'scaled'>, string>> = {
  changed: 'This PDF changed while its pages were being scaled. Try again.',
  failed: BAKE_FAILED_COPY,
};

/** Scales the pages of `scaled` in the stored file, `changes` written over them at their own size; says how it went. */
export async function scaleStoredPages(
  deps: PdfScaleDeps,
  scaled: readonly PageScaled[],
  changes?: Uint8Array,
): Promise<PdfScaleOutcome> {
  const failed = (why: string): PdfScaleOutcome => {
    debugLog('[pdf] pages-scale-failed', why);
    return 'failed';
  };
  const baked = await bakeSaved(deps);
  if (!baked.ok) return failed(baked.why);
  const written = await deps.engine.scalePages(baked.bytes, scaled, changes);
  if (!written) return failed('engine');
  const stored = await storeRewrite(deps, { reason: 'scaled', bytes: written.bytes, at: baked.at });
  if (stored.outcome === 'stored') return 'scaled';
  if (!stored.refused) return failed(stored.why);
  debugLog(`[pdf] pages-scale-refused name=${stored.why} tab=${deps.tabId}`);
  return stored.outcome;
}

/** The pages at `indexes` scaled to fit `size` (as shown, in points), those that would come out as they are left out. */
export function pagesToFit(
  pages: readonly PageInfo[],
  indexes: readonly number[],
  reads: readonly (PageBoxesRead | null)[],
  size: readonly [number, number],
): PageScaled[] {
  return indexes.flatMap((page, at) => {
    const shown = reads[at]?.crop;
    const to = shown ? PageScale.fit(shown, size, pages[page]!.rotation) : null;
    return shown && to && !PageScale.changesNothing(to, shown) ? [{ page, to }] : [];
  });
}

/**
 * Writes a set over the pages it stands on, each shrunk to make room for it: `written`; `none` where it draws on no
 * page, so there is none to shrink; or the problem to say.
 */
export async function addShrinking(
  deps: PdfScaleDeps,
  pages: readonly PageInfo[],
  { id, set }: { readonly id: string; readonly set: HeaderFooterSet },
): Promise<'written' | 'none' | { readonly problem: string }> {
  const reads = await deps.engine.pageBoxes(pages.map((_, page) => page));
  const scaled: PageScaled[] = [];
  for (const [page, { rotation }] of pages.entries()) {
    const read = reads[page];
    if (!read) continue;
    const frame = { box: read.crop, turn: rotation };
    const room = HeaderFooter.room(set, frame, { page: page + 1, pages: pages.length });
    if (room === null) {
      debugLog('[pdf] header-footer-refused reason=no-room');
      return { problem: PdfHeaderFooterCopy.noRoom(page + 1) };
    }
    if (room) scaled.push({ page, to: PageScale.shrunk(frame, room) });
  }
  if (scaled.length === 0) return 'none';
  const added = PdfLiveChanges.load();
  PdfChange.apply(added, PdfChange.headerFooter(id, set));
  const outcome = await scaleStoredPages(deps, scaled, PdfLiveChanges.encode(added));
  return outcome === 'scaled' ? 'written' : { problem: SCALE_SAID[outcome] };
}
