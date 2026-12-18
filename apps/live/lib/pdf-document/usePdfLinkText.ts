'use client';

// The text the Link tool links (docs/specs/035-pdf-documents/objects.md "Links": Linking text): a selection in the
// caret's text box first, else the page's text selected, which is let go once linked; and where it is drawn in the
// window, read from the pages as the tool is taken up.
import { useMemo, useSyncExternalStore } from 'react';
import { pdfSelectionBox } from './pdf-selection-drawn';
import { textEditKey } from './pdf-text-edit-changes';
import { pdfBoxSelected } from './pdf-text-link';
import type { PdfLinkText } from './usePdfLinkTool';
import type { PdfTextEdits } from './usePdfTextEdits';

const NO_CARET = () => null;

export function usePdfLinkText(
  edits: Pick<PdfTextEdits, 'caret' | 'texts'>,
  selection: Omit<PdfLinkText, 'anchor'>,
  pagesElement: HTMLElement | null,
): PdfLinkText {
  const caretAt = useSyncExternalStore(edits.caret.subscribe, edits.caret.get, NO_CARET);
  const words = caretAt ? edits.texts.get(textEditKey(caretAt.page, caretAt.box)) : undefined;
  const { selected, clear } = selection;
  return useMemo(() => {
    const inBox = caretAt ? pdfBoxSelected(caretAt, words ?? caretAt.box.runs) : null;
    return {
      selected: inBox ?? selected,
      clear: inBox ? () => {} : clear,
      anchor: () => (pagesElement ? pdfSelectionBox(pagesElement) : null),
    };
  }, [caretAt, words, selected, clear, pagesElement]);
}
