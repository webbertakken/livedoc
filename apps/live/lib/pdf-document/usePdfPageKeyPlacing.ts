'use client';

// One page's part in placing by keyboard (docs/specs/035-pdf-documents/accessibility.md "Keyboard alone"): its placer,
// offered while it is drawn, placing the tool in hand's mark at the text caret or else its centre (a Text's or a Callout's box opened there,
// any other tool's press made there); a signature field's control placing the Sign tool's signature into it; and the
// control of a mark placed by keyboard focused once it shows with Select in hand, which selects it.
import { useEffect, useRef } from 'react';
import type { PageField, PagePoint, PageReading } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { boxCentre } from './pdf-typed';
import type { PdfPageKeyPlacing } from './usePdfKeyPlacing';
import type { PdfPageTool } from './usePdfMarkTools';
import type { PdfPageStamping } from './usePdfStampTool';

/** How a page's typing box is opened from outside it: at a place in page space. */
export type PdfTypingOpener = { readonly openAt: (at: PagePoint) => void };

export function usePdfPageKeyPlacing({
  index,
  keys,
  tool,
  typing,
  stamping,
  reading,
  box,
  marks,
  drawn,
}: {
  index: number;
  // The surface's placing by keyboard; null where it is not offered.
  keys: PdfPageKeyPlacing | null;
  tool: PdfPageTool;
  // Whether a Text, a Callout or a fill Text is in hand: its box opened by the opener.
  typing: boolean;
  // Where a placing tool's press goes; null while none is in hand.
  stamping: PdfPageStamping | null;
  // The page as it reads, its box in page space; null before the page is drawn.
  reading: () => PageReading | null;
  // The page's box on screen, holding the marks' controls.
  box: HTMLElement | null;
  // The page's marks: a mark placed by keyboard is focused once it is among them.
  marks: readonly { readonly id: string }[];
  // Whether the page is drawn, its marks' controls laid over it.
  drawn: boolean;
}) {
  const opener = useRef<PdfTypingOpener | null>(null);

  useEffect(() => {
    if (!keys) return;
    keys.register(index, (spot) => {
      const page = reading();
      if (!page) return null;
      const at = spot ?? boxCentre(page.page);
      if (typing) {
        if (!opener.current) return null;
        opener.current.openAt(at);
        return Promise.resolve(null);
      }
      return stamping ? stamping.onStamp(index, at, page) : null;
    });
    return () => keys.register(index, null);
  });

  const focusing = keys?.focusing ?? null;
  useEffect(() => {
    if (!keys || !focusing || focusing.page !== index || tool !== 'select' || !drawn) return;
    if (!marks.some((mark) => mark.id === focusing.id)) return;
    const control = box?.querySelector<HTMLElement>(`[data-pdf-mark-control="${focusing.id}"]`);
    if (!control) return;
    control.focus();
    keys.focused();
  }, [keys, focusing, index, tool, marks, box, drawn]);

  /** A signature field's control pressed: the Sign tool's signature placed into it, then selected. */
  const signInField = (field: PageField) => {
    const page = reading();
    if (!page || !stamping) {
      debugLog(`[pdf] placed-by-key-refused reason=not_drawn page=${index + 1}`);
      return;
    }
    debugLog(`[pdf] placed-by-key tool=sign field=${field.name}`);
    void stamping.onStamp(index, boxCentre([...field.rect]), page).then((id) => {
      if (id) keys?.placed(index, id);
    });
  };

  return { opener, signInField };
}
