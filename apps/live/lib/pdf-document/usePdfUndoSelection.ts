'use client';

// The selection a step of undo puts back (docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo"): as each
// step begins, what this person has selected is read, by page name, from every surface that selects: the marks, the
// pictures and shapes, the text box, and the organise view's pages. When the step is taken back or made again, each is
// put back on its page's index in the pages as they then stand, once they are drawn, so a step that moved pages finds
// them where they went; the marks put back take the keys, as a press leaves them. What is gone since (a mark the step
// removed) is left out by its surface, as it is for any change.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PdfObjectSelection, type PdfObjectChosen } from './pdf-object-selection';
import type { PageSelection } from './pdf-page-selection';
import { textBoxId } from './pdf-text-edit-changes';
import type { PdfTextBoxSelection } from './pdf-text-box-selection';
import type { PdfSelectionBack, PdfUndo } from './pdf-undo';
import type { PdfMarksChosen } from './usePdfMarkSelection';

/** The surfaces that select, each read and put back. */
export type PdfSelecting = {
  readonly marks: {
    readonly chosen: PdfMarksChosen | null;
    readonly putBack: (back: PdfMarksChosen | null) => void;
    /** Gives a mark put back the keys once its page shows it; null while marks may not be changed. */
    readonly focus: ((page: number, id: string) => void) | null;
  };
  readonly objects: Pick<PdfObjectSelection, 'get' | 'set'>;
  readonly textBox: Pick<PdfTextBoxSelection, 'get' | 'select'>;
  readonly organise: {
    readonly open: boolean;
    readonly selection: PageSelection;
    readonly putBack: (back: PageSelection) => void;
  };
};

/** What a step puts back: each surface's selection, on its page's index now (-1 where the page is not shown). */
type Back = {
  readonly marks: { readonly at: number; readonly ids: readonly string[] } | null;
  readonly objects: { readonly at: number; readonly chosen: PdfObjectChosen } | null;
  readonly box: { readonly at: number; readonly name: string } | null;
  readonly pages: PageSelection | null;
};

export function usePdfUndoSelection({
  undo,
  pages,
  selecting,
}: {
  undo: Pick<PdfUndo, 'keep' | 'onReturn'> | null;
  /** The pages in the live order; null while none is shown. */
  pages: readonly Pick<PageInfo, 'name'>[] | null;
  selecting: PdfSelecting;
}): void {
  // Puts each surface's selection back, where its page is still shown.
  const putBack = useEffectEvent((back: Back) => {
    const { marks, objects, box, pages: chosen } = back;
    const shown = <Kept extends { at: number }>(kept: Kept | null) =>
      kept && kept.at >= 0 ? kept : null;
    const marksBack = shown(marks);
    const objectsBack = shown(objects);
    const boxBack = shown(box);
    selecting.marks.putBack(marksBack ? { page: marksBack.at, ids: marksBack.ids } : null);
    const [first] = marksBack?.ids ?? [];
    if (marksBack && first) selecting.marks.focus?.(marksBack.at, first);
    selecting.objects.set(objectsBack ? { ...objectsBack.chosen, page: objectsBack.at } : null);
    if (boxBack) selecting.textBox.select(boxBack.at, boxBack.name);
    if (chosen) selecting.organise.putBack(chosen);
    debugLog(
      `[pdf] undo-selection marks=${marksBack?.ids.length ?? 0} objects=${
        objectsBack ? PdfObjectSelection.all(objectsBack.chosen).length : 0
      } box=${boxBack !== null} pages=${chosen?.chosen.size ?? 0}`,
    );
  });
  // Reads what is selected now, and answers how to put it back: run from the undo's own step, as an effect event.
  const read = useEffectEvent((): PdfSelectionBack => {
    const nameOf = (index: number) => pages?.[index]?.name;
    const marks = selecting.marks.chosen;
    const marksPage = marks ? nameOf(marks.page) : undefined;
    const objects = selecting.objects.get();
    const objectsPage = objects ? nameOf(objects.page) : undefined;
    const box = selecting.textBox.get();
    const boxPage = box ? nameOf(box.page) : undefined;
    const pagesChosen = selecting.organise.open ? selecting.organise.selection : null;
    return (indexOf) =>
      putBack({
        marks: marks && marksPage ? { at: indexOf(marksPage), ids: marks.ids } : null,
        objects: objects && objectsPage ? { at: indexOf(objectsPage), chosen: objects } : null,
        box: box && boxPage ? { at: indexOf(boxPage), name: textBoxId(box.box) } : null,
        pages: pagesChosen,
      });
  });
  // A selection to put back once the pages the step left are drawn, and the last one put back.
  const [returned, setReturned] = useState<{ back: PdfSelectionBack } | null>(null);
  const putBackLast = useRef<typeof returned>(null);

  useEffect(() => {
    if (!undo) return undefined;
    const stopKeeping = undo.keep(() => read());
    const stopListening = undo.onReturn((_, back) => setReturned({ back }));
    return () => {
      stopKeeping();
      stopListening();
    };
  }, [undo]);

  // After the render that draws the pages the step left, before paint.
  useLayoutEffect(() => {
    if (!returned || !pages || putBackLast.current === returned) return;
    putBackLast.current = returned;
    returned.back((name) => pages.findIndex((page) => page.name === name));
  }, [returned, pages]);
}
