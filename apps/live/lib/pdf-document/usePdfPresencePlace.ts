'use client';

// This person's place in a PDF (docs/specs/035-pdf-documents/live-editing-and-storage.md "Presence"): the page in view
// and the mode, said for the tab this person is on and taken back on leaving it; and what they hold (the text box they
// type in, else the field that has the keys, else a mark, else their text selection) while focus is within the
// surface. React's focus events
// bubble through portals, so a menu open from the surface keeps it.
import { useCallback, useEffect, useState } from 'react';
import type { PdfPresenceMode } from '@livedoc/api-schema';
import { heldOf } from './pdf-presence-held';
import { setLocalPdfPresence } from './pdf-presence-store';
import type { PdfBoxHeld } from './pdf-text-box-hold';
import type { PdfMarksChosen } from './usePdfMarkSelection';
import type { PdfTextSelected } from './usePdfTextSelection';

export type PdfPresenceFocus = {
  /**
   * The surface's root's focus and blur: focus moving within it is a blur then a focus, kept as within. A focus on a
   * field's control holds that field.
   */
  readonly onFocus: (event?: { readonly target: EventTarget | null }) => void;
  readonly onBlur: () => void;
};

/** A field's control's place, by its page's index and its place in that page's tab order; null for anything else. */
function fieldPlaceOf(target: EventTarget | null): { page: number; at: number } | null {
  if (!(target instanceof HTMLElement)) return null;
  const { pdfFieldPage, pdfFieldAt } = target.dataset;
  if (pdfFieldPage === undefined || pdfFieldAt === undefined) return null;
  return { page: Number(pdfFieldPage), at: Number(pdfFieldAt) };
}

export function usePdfPresencePlace({
  tabId,
  present,
  pages,
  page,
  mode,
  chosen,
  text,
  reviews,
  box,
}: {
  tabId: string;
  // The tab is the one this person is on: the other pane of a split says nothing.
  present: boolean;
  pages: readonly { readonly name: string }[] | null;
  // The page in view, by index.
  page: number;
  mode: PdfPresenceMode;
  // The marks selected, and the text selected.
  chosen: PdfMarksChosen | null;
  text: Pick<PdfTextSelected, 'page' | 'spans'> | null;
  // The session reviews: a Viewer holds nothing.
  reviews: boolean;
  // The text box this person types in, while they hold it (editing-text.md "Together").
  box: PdfBoxHeld | null;
}): PdfPresenceFocus {
  const [focused, setFocused] = useState(false);
  // The field that has the keys, by its page's index and its place in that page's tab order.
  const [inField, setInField] = useState<{ page: number; at: number } | null>(null);
  const fieldPage = inField ? pages?.[inField.page]?.name : undefined;
  const textPage = text ? pages?.[text.page]?.name : undefined;
  const held = heldOf({
    box,
    chosen,
    text: text && textPage ? { page: textPage, spans: text.spans } : null,
    field: inField && fieldPage ? { page: fieldPage, at: inField.at } : null,
    focused,
    reviews,
  });
  // A place alike to the last is not said again (setLocalPdfPresence), so a selection made anew alike sends nothing.
  useEffect(() => {
    if (!present || !pages) return;
    const shown = pages[Math.min(page, pages.length - 1)];
    if (shown) setLocalPdfPresence(tabId, { page: shown.name, mode, held });
  }, [present, pages, page, tabId, mode, held]);
  useEffect(() => (present ? () => setLocalPdfPresence(tabId, null) : undefined), [present, tabId]);
  const onFocus = useCallback((event?: { readonly target: EventTarget | null }) => {
    setFocused(true);
    setInField(fieldPlaceOf(event?.target ?? null));
  }, []);
  const onBlur = useCallback(() => setFocused(false), []);
  return { onFocus, onBlur };
}
