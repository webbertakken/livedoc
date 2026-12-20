'use client';

// A drag across one page's text with a text tool in hand (docs/specs/035-pdf-documents/marks.md "Making a mark"): the
// text under the drag shown as it goes, asked of the engine one place at a time so the latest place always follows,
// and the text it covered handed over to be marked once let go. With Mark for redaction in hand
// (redaction-and-protection.md "Marking"), a drag begun on no text spans an area instead: its box shown as it goes, and
// the area, with the text under it, handed over once let go.
import { useRef, useState } from 'react';
import {
  PageText,
  type Box,
  type PagePoint,
  type PdfEngine,
  type Quad,
  type TextSelection,
} from '@livedoc/pdf-documents';
import type { PdfPageTexts } from './pdf-page-texts';
import { areaCovered, redactionArea, type RedactionCovered } from './pdf-redaction-mark';

type Drag = {
  from: PagePoint;
  asking: boolean;
  next: PagePoint | null;
  // Where the pointer last was: an area's box shown there once the page's text says it is one.
  last: PagePoint;
  // Whether the drag spans an area: null until the page's text says whether it began on any.
  area: Promise<boolean> | boolean;
};

export function usePdfPageTextMark({
  index,
  engine,
  onMark,
  texts = null,
  onArea = null,
}: {
  index: number;
  engine: Pick<PdfEngine, 'selectText'>;
  // The text a drag covered, to mark.
  onMark: (index: number, selection: TextSelection) => void;
  // The pages' text, which says whether a drag began on any; null where none is read.
  texts?: PdfPageTexts | null;
  // The area a drag begun on no text spans, to mark; null where no tool marks an area.
  onArea?: ((index: number, covered: RedactionCovered) => void) | null;
}) {
  const [preview, setPreview] = useState<readonly Quad[]>([]);
  const [areaPreview, setAreaPreview] = useState<Box | null>(null);
  const drag = useRef<Drag | null>(null);

  // The text under the drag so far, asked one at a time: the latest place always follows.
  const previewTo = (to: PagePoint) => {
    const dragging = drag.current;
    if (!dragging) return;
    dragging.last = to;
    if (dragging.area === true) {
      setAreaPreview(redactionArea(dragging.from, to));
      return;
    }
    if (dragging.asking) {
      dragging.next = to;
      return;
    }
    dragging.asking = true;
    void engine.selectText(index, dragging.from, to).then((selection) => {
      if (drag.current !== dragging) return;
      dragging.asking = false;
      setPreview(selection?.quads ?? []);
      const next = dragging.next;
      dragging.next = null;
      if (next) previewTo(next);
    });
  };

  /** The area from `from` to `to` handed over, with the text under it. */
  const markArea = async (from: PagePoint, to: PagePoint) => {
    const area = redactionArea(from, to);
    if (!area || !onArea) return;
    const text = texts ? await texts.read(index) : null;
    onArea(index, areaCovered(area, text ? PageText.within(text, area) : ''));
  };

  return {
    preview,
    // The area a drag spans so far; null while none is drawn.
    areaPreview,
    // Whether a drag is under way.
    dragging: () => drag.current !== null,
    begin: (from: PagePoint) => {
      const dragging: Drag = { from, asking: false, next: null, last: from, area: false };
      if (onArea)
        dragging.area = (texts ? texts.read(index) : Promise.resolve(null)).then((text) => {
          const area = !text || !PageText.covers(text, from);
          dragging.area = area;
          if (area && drag.current === dragging) {
            setPreview([]);
            setAreaPreview(redactionArea(from, dragging.last));
          }
          return area;
        });
      drag.current = dragging;
    },
    move: previewTo,
    /** The drag let go at `to`, its text or its area marked; or, `to` null, let go unmade. */
    end: (to: PagePoint | null) => {
      const dragging = drag.current;
      drag.current = null;
      setPreview([]);
      setAreaPreview(null);
      if (!dragging || !to) return;
      const markText = () =>
        engine.selectText(index, dragging.from, to).then((selection) => {
          if (selection) onMark(index, selection);
        });
      if (dragging.area === false) void markText();
      else
        void Promise.resolve(dragging.area).then((area) =>
          area ? markArea(dragging.from, to) : markText(),
        );
    },
  };
}
