'use client';

// A drag across one page's text with a text tool in hand (docs/specs/035-pdf-documents/marks.md "Making a mark"): the
// text under the drag shown as it goes, asked of the engine one place at a time so the latest place always follows,
// and the text it covered handed over to be marked once let go. With a tool that marks areas in hand, a drag begun on
// no text spans an area instead, shown as it goes and handed over once let go: Mark for redaction's with the text under
// it (redaction-and-protection.md "Marking"), Highlight's only while no text is under it (marks.md "Kinds": Area
// highlight).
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
import { areaBetween, type PdfAreaMarking } from './pdf-area-highlight';

type Drag = {
  from: PagePoint;
  asking: boolean;
  next: PagePoint | null;
  // Where the pointer last was: an area's box shown there once the page's text says it is one.
  last: PagePoint;
  // Whether the drag began on text, which it then marks; null until the page's text says so.
  onText: boolean | null;
  // The page's text, null where it has none.
  text: PageText | null;
  // The page's text read; settled at once where no area is marked.
  read: Promise<void>;
};

export function usePdfPageTextMark({
  index,
  engine,
  onMark,
  texts = null,
  areas = null,
}: {
  index: number;
  engine: Pick<PdfEngine, 'selectText'>;
  // The text a drag covered, to mark.
  onMark: (index: number, selection: TextSelection) => void;
  // The pages' text, which says whether a drag began on any; null where none is read.
  texts?: PdfPageTexts | null;
  // What marks the area a drag begun on no text spans; null where the tool in hand marks none.
  areas?: PdfAreaMarking | null;
}) {
  const [preview, setPreview] = useState<readonly Quad[]>([]);
  const [areaPreview, setAreaPreview] = useState<Box | null>(null);
  const drag = useRef<Drag | null>(null);

  /**
   * The area a drag from where it began to `to` spans; null where it marks the text it covers instead: begun on text,
   * met by it where the area may hold none, or too flat to be an area, as a level drag begun between two words.
   */
  const areaTo = (dragging: Drag, to: PagePoint): { area: Box; text: string } | null => {
    if (!areas || dragging.onText !== false) return null;
    const area = areaBetween(dragging.from, to);
    if (!area) return null;
    const text = dragging.text ? PageText.within(dragging.text, area) : '';
    return text === '' || areas.overText ? { area, text } : null;
  };

  // What the drag spans so far: an area, or the text under it, asked one place at a time so the latest always follows.
  const previewTo = (to: PagePoint) => {
    const dragging = drag.current;
    if (!dragging) return;
    dragging.last = to;
    const spanned = areaTo(dragging, to);
    if (spanned) {
      dragging.next = null;
      setPreview([]);
      setAreaPreview(spanned.area);
      return;
    }
    setAreaPreview(null);
    if (dragging.asking) {
      dragging.next = to;
      return;
    }
    dragging.asking = true;
    void engine.selectText(index, dragging.from, to).then((selection) => {
      if (drag.current !== dragging) return;
      dragging.asking = false;
      // An answer that comes once the drag spans an area again is for a place it left.
      if (!areaTo(dragging, dragging.last)) setPreview(selection?.quads ?? []);
      const next = dragging.next;
      dragging.next = null;
      if (next) previewTo(next);
    });
  };

  return {
    preview,
    // The area a drag spans so far; null while none is drawn.
    areaPreview,
    // Whether a drag is under way.
    dragging: () => drag.current !== null,
    begin: (from: PagePoint) => {
      const dragging: Drag = {
        ...{ from, last: from, asking: false, next: null },
        ...{ onText: areas ? null : true, text: null, read: Promise.resolve() },
      };
      if (areas)
        dragging.read = (texts ? texts.read(index) : Promise.resolve(null)).then((text) => {
          dragging.text = text;
          dragging.onText = text !== null && PageText.covers(text, from);
          // Moved since it began, on no text: what it spans is shown now.
          const moved = drag.current === dragging && dragging.last !== from;
          if (moved && !dragging.onText) previewTo(dragging.last);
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
      const mark = () => {
        const spanned = areaTo(dragging, to);
        if (spanned) return areas?.mark(index, spanned.area, spanned.text);
        void engine.selectText(index, dragging.from, to).then((selection) => {
          if (selection) onMark(index, selection);
        });
      };
      if (dragging.onText === null) void dragging.read.then(mark);
      else mark();
    },
  };
}
