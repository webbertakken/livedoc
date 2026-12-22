// The pages' tab sequence (docs/specs/035-pdf-documents/accessibility.md "Keyboard"; keyboard-shortcuts.md "Selections,
// marks and comments"): within each page its marks and links in reading order, as they show, then its fields in the
// file's own tab order; page after page. Pure: boxes in, an order out.

/** A box as `getBoundingClientRect` gives one. */
type Box = { readonly left: number; readonly top: number; readonly height: number };

/** Items in reading order by their boxes: lines from the top, each line from the left. Items share a line where their
 *  tops lie within half the shorter's height of the line's first. */
export function inReadingOrder<Item>(items: readonly Item[], boxOf: (item: Item) => Box): Item[] {
  const byTop = [...items].sort((a, b) => boxOf(a).top - boxOf(b).top);
  const lines: Item[][] = [];
  for (const item of byTop) {
    const line = lines.at(-1);
    const first = line ? boxOf(line[0]!) : null;
    const box = boxOf(item);
    if (line && first && box.top - first.top < Math.min(first.height, box.height) / 2)
      line.push(item);
    else lines.push([item]);
  }
  return lines.flatMap((line) => line.sort((a, b) => boxOf(a).left - boxOf(b).left));
}

/** A page's stops: its marks and links in reading order, then its fields in their own order. */
export type PageStops<Item> = { readonly stops: readonly Item[]; readonly fields: readonly Item[] };

/** The stop after or before `from` in the pages' sequence; null past either end. */
export function stopBeside<Item>(
  pages: readonly PageStops<Item>[],
  from: Item,
  back: boolean,
): Item | null {
  const sequence = pages.flatMap((page) => [...page.stops, ...page.fields]);
  const at = sequence.indexOf(from);
  if (at < 0) return null;
  return sequence[at + (back ? -1 : 1)] ?? null;
}

/** The first stop from the page at `page` on; null where no page from there has any. */
export function firstStopFrom<Item>(pages: readonly PageStops<Item>[], page: number): Item | null {
  for (const { stops, fields } of pages.slice(Math.max(0, page))) {
    const first = stops[0] ?? fields[0];
    if (first) return first;
  }
  return null;
}
