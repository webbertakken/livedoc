'use client';

// The text box this person holds by typing in it (docs/specs/035-pdf-documents/editing-text.md "Together"): the
// caret's box from its placing, each key there holding it again, let go as the caret leaves or as
// PDF_TEXT_BOX_HOLD_MS passes without a key. Told to presence, which says it to the others.
import { useEffect, useState } from 'react';
import { boxHeldOf, PDF_TEXT_BOX_HOLD_MS, type PdfBoxHeld } from './pdf-text-box-hold';
import type { PdfTextCaretStore } from './pdf-text-caret-store';

const same = (one: PdfBoxHeld | null, other: PdfBoxHeld | null) =>
  one === other ||
  (one !== null && other !== null && one.page === other.page && one.name === other.name);

export function usePdfTextBoxHold(
  caret: Pick<PdfTextCaretStore, 'get' | 'keyedAt' | 'subscribe'>,
  pages: readonly { readonly name: string }[] | null,
): PdfBoxHeld | null {
  const [held, setHeld] = useState<PdfBoxHeld | null>(null);
  useEffect(() => {
    let lapse: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(lapse);
      const keyedAt = caret.keyedAt();
      const now = Date.now();
      const next = boxHeldOf(caret.get(), keyedAt, now, pages);
      setHeld((before) => (same(before, next) ? before : next));
      if (next && keyedAt !== null) lapse = setTimeout(check, keyedAt + PDF_TEXT_BOX_HOLD_MS - now);
    };
    check();
    const stop = caret.subscribe(check);
    return () => {
      stop();
      clearTimeout(lapse);
    };
  }, [caret, pages]);
  return held;
}
