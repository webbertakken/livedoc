'use client';

// One page's snapping while a line or shape is drawn on it (docs/specs/035-pdf-documents/marks.md "Making a mark":
// Snapping): the page's lines read as a shape tool is taken, each point of the drawing snapped to them within
// PDF_SNAP_PX on screen, and the lines it snapped to, shown until the drawing ends. ⌘, or Ctrl, held turns it off.
import { useEffect, useState } from 'react';
import type { PagePoint, PageReading, Segment } from '@livedoc/pdf-documents';
import { sidesOf, snapPoint, snapRulesOf, type SnapRules } from './pdf-shape-snap';
import type { PdfRulesOf } from './usePdfPageRules';

/** The keys that turn snapping off for as long as they are held. */
type Held = { readonly metaKey: boolean; readonly ctrlKey: boolean };

/** A point of a line or shape snapped, the line it snapped to shown. */
export type SnapTo = (at: PagePoint, held: Held) => PagePoint;

const NONE: readonly Segment[] = [];

export function usePdfPageSnap({
  index,
  rulesOf,
  reading,
  reach,
}: {
  index: number;
  // The pages' lines, while a line or shape tool that snaps is in hand; null while none is.
  rulesOf: PdfRulesOf | null;
  // The page as it reads, its box in page space; null before the page is drawn.
  reading: () => PageReading | null;
  // PDF_SNAP_PX in the page's points.
  reach: number;
}) {
  // The page's lines as read, and what they were read from; none where they could not be.
  const [read, setRead] = useState<{ of: PdfRulesOf; rules: readonly SnapRules[] } | null>(null);
  const [lines, setLines] = useState<readonly Segment[]>(NONE);

  useEffect(() => {
    if (!rulesOf) return undefined;
    let gone = false;
    void rulesOf(index).then((rules) => {
      if (!gone) setRead({ of: rulesOf, rules: rules ? [snapRulesOf(rules)] : [] });
    });
    return () => {
      gone = true;
    };
  }, [index, rulesOf]);

  const to: SnapTo = (at, held) => {
    const page = rulesOf ? reading()?.page : undefined;
    if (!page || held.metaKey || held.ctrlKey) {
      setLines(NONE);
      return at;
    }
    const own = read?.of === rulesOf ? read.rules : [];
    const snapped = snapPoint(at, [...own, sidesOf(page)], reach);
    setLines(snapped.lines);
    return snapped.at;
  };

  return {
    /** The lines the drawing is snapped to now. */
    lines: rulesOf ? lines : NONE,
    to,
    /** The drawing ended: no line shown. */
    done: () => setLines(NONE),
  };
}
