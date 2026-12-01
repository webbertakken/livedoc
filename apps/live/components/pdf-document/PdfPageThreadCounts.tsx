'use client';

// The threads a page's marks carry (docs/specs/035-pdf-documents/comments.md "Anchors"): beside each mark with an open
// thread, a small count of its comments at the mark's top right; the selected thread's mark outlined in the focus
// colour, drawn stronger. Shown, never pressed: the card carries the words, so they are hidden from screen readers.
import { Mark, type PageMatrix } from '@livedoc/pdf-documents';
import { Chip } from '@livedoc/ui';
import { linkBox, percentStyle } from './PdfPageLinks';

export function PdfPageThreadCounts({
  matrix,
  width,
  height,
  marks,
  counts,
  selected,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  marks: readonly Mark[];
  counts: ReadonlyMap<string, number>;
  selected: string | null;
}) {
  return marks.flatMap((mark) => {
    const count = counts.get(mark.id);
    if (count === undefined) return [];
    const box = linkBox(matrix, Mark.bounds(mark), width, height);
    return [
      mark.id === selected ? (
        <div
          key={`${mark.id}:selected`}
          aria-hidden
          data-pdf-thread-selected={mark.id}
          className="pointer-events-none absolute rounded-control ring-2 ring-(--office-focus)"
          style={percentStyle(box)}
        />
      ) : null,
      <Chip
        key={mark.id}
        aria-hidden
        data-pdf-thread-count={mark.id}
        className="pointer-events-none absolute h-icon-row min-w-icon-row -translate-y-1/2 justify-center bg-(--office-primary) px-1 text-glyph font-medium text-(--office-primary-ink)"
        style={{ left: `${box.left + box.width}%`, top: `${box.top}%` }}
      >
        {count}
      </Chip>,
    ];
  });
}
