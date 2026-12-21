'use client';

// The keys between what a version changed (docs/specs/035-pdf-documents/version-history.md "Show changes"): inside the
// version's own surface, which knows its pages and its engine, each step goes to the next or previous change in page
// order, scrolls its page into view and marks the change gone to, which its page then scrolls to the middle. A field's
// page is read from the file once, on the first step that needs it. The surface hands its step to version history,
// which owns the keys and says where each step went.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PageInfo, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import {
  pdfVersionChangeSaid,
  pdfVersionStep,
  pdfVersionStops,
  type PdfVersionChangesShown,
} from './pdf-version-changes';

/** A step between changes: where it went, said; null where nothing is drawn. */
export type PdfVersionChangeStep = (forward: boolean) => Promise<string | null>;

/** A version's changes as its surface draws them, and where the surface hands its step. */
export type PdfVersionChangesDrawing = {
  readonly shown: PdfVersionChangesShown;
  readonly onStep: (step: PdfVersionChangeStep | null) => void;
};

const NO_FIELDS: ReadonlyMap<string, number> = new Map();

/** Each wanted field's page: the first page whose fields name it, read page by page until all are found. */
async function fieldPagesOf(
  engine: Pick<PdfEngine, 'fields'>,
  pages: number,
  wanted: ReadonlySet<string>,
): Promise<ReadonlyMap<string, number>> {
  const found = new Map<string, number>();
  for (let index = 0; index < pages && found.size < wanted.size; index += 1) {
    for (const field of await engine.fields(index)) {
      if (wanted.has(field.name) && !found.has(field.name)) found.set(field.name, index);
    }
  }
  return found;
}

export function usePdfVersionChangeSteps({
  drawing,
  engine,
  pages,
  goToPage,
}: {
  drawing: PdfVersionChangesDrawing | null;
  engine: Pick<PdfEngine, 'fields'> | null;
  pages: readonly PageInfo[] | null;
  goToPage: (index: number) => void;
}): PdfVersionChangesShown | null {
  const shown = drawing?.shown ?? null;
  // The change gone to, and the fields' pages read, each for the changes drawn: other changes start the keys again
  // from the first, and read their fields' pages afresh.
  const [went, setWent] = useState<{ for: PdfVersionChangesShown; key: string } | null>(null);
  const fieldPages = useRef<{
    for: PdfVersionChangesShown;
    read: Promise<ReadonlyMap<string, number>>;
  } | null>(null);
  const current = went && went.for === shown ? went.key : null;

  const step = useCallback<PdfVersionChangeStep>(
    async (forward) => {
      if (!shown || !engine || !pages) return null;
      const wanted = new Set(shown.fields.keys());
      const readFields = () => {
        const held = fieldPages.current;
        if (held?.for === shown) return held.read;
        const read = fieldPagesOf(engine, pages.length, wanted).catch((error: unknown) => {
          debugLog(`[pdf] version-change-fields-unread error=${String(error)}`);
          return NO_FIELDS;
        });
        fieldPages.current = { for: shown, read };
        return read;
      };
      const fields = wanted.size === 0 ? NO_FIELDS : await readFields();
      const stops = pdfVersionStops(shown, {
        order: pages.map((page) => page.name),
        fieldPages: fields,
      });
      const to = pdfVersionStep(stops, current, forward);
      debugLog(
        `[pdf] version-change-step forward=${forward} at=${to ? to.index + 1 : 0} of=${stops.length}`,
      );
      if (!to) return null;
      setWent({ for: shown, key: to.stop.key });
      goToPage(to.stop.page);
      return pdfVersionChangeSaid(to.index, stops.length, to.stop.page);
    },
    [shown, current, engine, pages, goToPage],
  );

  const onStep = drawing?.onStep;
  useEffect(() => {
    if (!onStep) return;
    onStep(step);
    return () => onStep(null);
  }, [onStep, step]);

  return useMemo(() => (shown ? { ...shown, current } : null), [shown, current]);
}
