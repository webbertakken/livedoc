// A link moved or resized with the Link tool (docs/specs/035-pdf-documents/objects.md "Links": Moving and resizing):
// its rectangle as the page shows it, moved by a drag or an arrow key, or one side or corner taken to the pointer, held
// on the page and never narrower than PDF_OBJECT_MIN_SIZE_PT; and that box back in page space. Worked as the page
// shows, so a handle follows the pointer however the page is turned. Pure.
import {
  PageView,
  PDF_OBJECT_MIN_SIZE_PT,
  type ObjectBounds,
  type PageMatrix,
  type PagePoint,
} from '@livedoc/pdf-documents';

/** A box in view space: the page as it shows, in points from its top left. */
export type ViewBox = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** A handle of a selected link: a corner or a side, by the edges it moves as the page shows. */
export const LINK_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type LinkHandle = (typeof LINK_HANDLES)[number];

/** The page as it shows, in points: the view space's size. */
type Shown = { readonly width: number; readonly height: number };

/** A link's rectangle as the page shows it. */
export function viewBoxOf(matrix: PageMatrix, [left, bottom, right, top]: ObjectBounds): ViewBox {
  const corners = [
    PageView.toView(matrix, { x: left, y: bottom }),
    PageView.toView(matrix, { x: right, y: top }),
  ];
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** A box shown back in page space, never a negative zero; null where the matrix cannot be turned back. */
export function pageRectOf(matrix: PageMatrix, box: ViewBox): ObjectBounds | null {
  const a = PageView.toPage(matrix, { x: box.left, y: box.top });
  const b = PageView.toPage(matrix, { x: box.right, y: box.bottom });
  if (!a || !b) return null;
  // Adding zero turns a negative zero into zero.
  return [
    Math.min(a.x, b.x) + 0,
    Math.min(a.y, b.y) + 0,
    Math.max(a.x, b.x) + 0,
    Math.max(a.y, b.y) + 0,
  ];
}

const held = (value: number, from: number, to: number) =>
  Math.min(Math.max(value, from), Math.max(from, to));

/** The box moved by `by`, its size kept, stopped at the page's edges. */
export function movedBox(box: ViewBox, by: PagePoint, shown: Shown): ViewBox {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const left = held(box.left + by.x, 0, shown.width - width);
  const top = held(box.top + by.y, 0, shown.height - height);
  return { left, top, right: left + width, bottom: top + height };
}

/**
 * The box with the edges `handle` names taken to `at`, the opposite ones staying; each edge held on the page and no
 * nearer its opposite than PDF_OBJECT_MIN_SIZE_PT.
 */
export function resizedBox(box: ViewBox, handle: LinkHandle, at: PagePoint, shown: Shown): ViewBox {
  const least = PDF_OBJECT_MIN_SIZE_PT;
  let { left, top, right, bottom } = box;
  if (handle.includes('w')) left = held(at.x, 0, right - least);
  if (handle.includes('e')) right = held(at.x, left + least, shown.width);
  if (handle.includes('n')) top = held(at.y, 0, bottom - least);
  if (handle.includes('s')) bottom = held(at.y, top + least, shown.height);
  return { left, top, right, bottom };
}

/** Each arrow's way on screen, in view units. */
const ARROWS: Readonly<Record<string, PagePoint>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/**
 * What an arrow does to a box (objects.md "Links": Moving and resizing; building-fields.md "Arranging fields": The
 * keys): moves it `step` the way it points on screen; with ⌥, where `resizes`, takes its right side or its bottom
 * that far, → and ↓ growing it. Null where the key is no arrow.
 */
export function keyedBox(
  box: ViewBox,
  key: { readonly key: string; readonly altKey: boolean },
  step: number,
  { shown, resizes }: { shown: Shown; resizes: boolean },
): { readonly box: ViewBox; readonly placed: 'moved' | 'resized' } | null {
  const arrow = ARROWS[key.key];
  if (!arrow) return null;
  if (!key.altKey || !resizes)
    return { box: movedBox(box, { x: arrow.x * step, y: arrow.y * step }, shown), placed: 'moved' };
  const sized =
    arrow.x === 0
      ? resizedBox(box, 's', { x: box.right, y: box.bottom + arrow.y * step }, shown)
      : resizedBox(box, 'e', { x: box.right + arrow.x * step, y: box.bottom }, shown);
  return { box: sized, placed: 'resized' };
}
