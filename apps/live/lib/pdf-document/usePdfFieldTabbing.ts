'use client';

// Moving through a PDF's fields (docs/specs/035-pdf-documents/fields.md "Filling": tab order, Next field;
// keyboard-shortcuts.md "Fields"): Tab and ⇧Tab in a field go to the next and the previous stop, across pages; a
// stop on a page not drawn yet is scrolled to, and given the keys once its fields are laid. Past either end the page's
// own keys go on. Next field goes on from the field that has the keys, else from the page in view, after the last to
// the first.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  fieldStops,
  firstStopFrom,
  stepFrom,
  type PdfFieldPlace,
  type PdfFieldStop,
} from './pdf-field-tabbing';
import { FILL_IN_NEXT_FIELD } from './pdf-menus';
import type { PdfFormFields } from './usePdfFormFields';

/** How long a stop on a page scrolled to may take to be laid before the keys stay where they were. */
export const PDF_FIELD_REACH_MS = 3_000;

/** A place's control, or a radio group's chosen button else its first, among the pages' controls. */
function controlOf(root: HTMLElement, stop: PdfFieldStop): HTMLElement | null {
  const page = `[data-pdf-field-page="${stop.page}"]`;
  if (!stop.group) return root.querySelector(`${page}[data-pdf-field-at="${stop.at}"]`);
  const buttons = [
    ...root.querySelectorAll<HTMLInputElement>(
      `${page}[data-pdf-field="${CSS.escape(stop.name)}"]`,
    ),
  ];
  return buttons.find((button) => button.checked) ?? buttons[0] ?? null;
}

/** The place of the control that has the keys, where it is a field's. */
function placeOf(element: Element | null): (PdfFieldPlace & { name: string }) | null {
  if (!(element instanceof HTMLElement)) return null;
  const { pdfFieldPage, pdfFieldAt, pdfField } = element.dataset;
  if (pdfFieldPage === undefined || pdfFieldAt === undefined || pdfField === undefined) return null;
  return { page: Number(pdfFieldPage), at: Number(pdfFieldAt), name: pdfField };
}

export function usePdfFieldTabbing({
  fields,
  pages,
  page,
  goToPage,
  filling,
}: {
  // Every page's fields in its tab order; null while they are read.
  fields: PdfFormFields | null;
  // The pages' scroller, which holds every page's controls.
  pages: HTMLElement | null;
  // The page in view, by its index.
  page: number;
  goToPage: (index: number) => void;
  // Whether fields take values now.
  filling: boolean;
}) {
  const stops = useMemo(() => (fields ? fieldStops(fields) : null), [fields]);
  // A stop being scrolled to: the frame that looks for its control.
  const reaching = useRef<number | null>(null);
  const stopReaching = () => {
    if (reaching.current !== null) cancelAnimationFrame(reaching.current);
    reaching.current = null;
  };
  useEffect(() => stopReaching, []);

  /** Gives a stop the keys, scrolling to its page where it is not laid yet. */
  const reach = useCallback(
    (stop: PdfFieldStop) => {
      if (!pages) return;
      stopReaching();
      const control = controlOf(pages, stop);
      if (control) return control.focus();
      goToPage(stop.page);
      const until = performance.now() + PDF_FIELD_REACH_MS;
      const look = () => {
        const laid = controlOf(pages, stop);
        if (laid) {
          reaching.current = null;
          return laid.focus();
        }
        if (performance.now() > until) {
          reaching.current = null;
          return debugLog(`[pdf] field-unreached page=${stop.page + 1}`);
        }
        reaching.current = requestAnimationFrame(look);
      };
      reaching.current = requestAnimationFrame(look);
    },
    [pages, goToPage],
  );

  /** Tab or ⇧Tab in the field at `from`: true where another field takes the keys. */
  const tab = useCallback(
    (from: PdfFieldPlace & { name: string }, back: boolean): boolean => {
      const next = stops ? stepFrom(stops, from, back) : null;
      if (!next) return false;
      reach(next);
      return true;
    },
    [stops, reach],
  );

  const actions: OfficeActions = useMemo(
    () =>
      filling && stops && stops.length > 0
        ? {
            [FILL_IN_NEXT_FIELD]: {
              run: () => {
                const from = placeOf(document.activeElement);
                const next =
                  (from ? stepFrom(stops, from, false) : firstStopFrom(stops, page)) ?? stops[0];
                if (next) reach(next);
              },
            },
          }
        : {},
    [filling, stops, page, reach],
  );

  return { tab, reach, actions };
}
