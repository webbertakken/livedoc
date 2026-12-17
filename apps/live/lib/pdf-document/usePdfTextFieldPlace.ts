'use client';

// New words put in a text box's caret field from outside its typing (docs/specs/035-pdf-documents/editing-text.md
// "Lists": Enter, ⇥ and ⇧⇥ in a list item, and Format > List), and the caret placed in them. React may draw the field
// once more with the words before, which moves its caret, so the caret is placed again once the field is drawn with
// the new words.
import { useLayoutEffect, useRef } from 'react';
import type { PdfTextCaretPlace } from './pdf-text-caret-store';

export function usePdfTextFieldPlace(
  // The words the field is drawn with.
  text: string,
  // The words put in the field and the selection set in them.
  show: (to: PdfTextCaretPlace) => void,
): (to: PdfTextCaretPlace) => void {
  const placing = useRef<PdfTextCaretPlace | null>(null);
  useLayoutEffect(() => {
    const to = placing.current;
    if (!to || to.value !== text) return;
    placing.current = null;
    show(to);
  });
  return (to) => {
    placing.current = to;
    show(to);
  };
}
