'use client';

// The open text box as formats reach it (docs/specs/035-pdf-documents/editing-text.md "Formatting"): the caret's box
// and selection told to the caret store as they change, so the toolbar and the Format menu read and change them; its
// field focused again when a format asks, given new words and a selection where the format put some (Format > List);
// and, while focus is in the shell's chrome and not in the field, a press anywhere but the chrome and the page's own
// boxes leaves the box, as a press outside it does with the field focused.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { inOfficeChrome } from '@/lib/office/office-chrome';
import type { PdfTextCaretPlace, PdfTextCaretStore } from './pdf-text-caret-store';

export function usePdfTextCaretHold({
  caret,
  page,
  box,
  laid,
  start,
  end,
  field,
  boxes,
  leave,
  place,
}: {
  caret: PdfTextCaretStore;
  page: number;
  // The box the caret is in, laid out as it shows; none when no box is open.
  box: TextBox | null;
  laid: TextBoxLaidOut | null;
  start: number;
  end: number;
  field: RefObject<HTMLTextAreaElement | null>;
  // The element holding the page's boxes: a press there is the page's own to answer.
  boxes: RefObject<HTMLElement | null>;
  // The box left: its words written, no caret.
  leave: () => void;
  // New words put in the field from outside it, and the caret placed in them.
  place: (to: PdfTextCaretPlace) => void;
}) {
  const latest = useRef(leave);
  const placing = useRef(place);
  useLayoutEffect(() => {
    latest.current = leave;
    placing.current = place;
  });

  useEffect(() => {
    if (box && laid) caret.set({ page, box, start, end, laid });
  }, [caret, page, box, laid, start, end]);

  useEffect(() => {
    if (!box) return undefined;
    const release = caret.onRefocus((to) => {
      if (to) placing.current(to);
      field.current?.focus();
    });
    const press = (event: PointerEvent) => {
      if (document.activeElement === field.current) return;
      if (inOfficeChrome(event.target)) return;
      if (event.target instanceof Node && boxes.current?.contains(event.target)) return;
      latest.current();
    };
    document.addEventListener('pointerdown', press, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      release();
      // Another page may hold the caret by now: only this page's is taken away.
      if (caret.get()?.page === page && caret.get()?.box === box) caret.set(null);
    };
  }, [caret, page, box, field, boxes]);
}
