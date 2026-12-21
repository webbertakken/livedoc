// Where the caret, the selection and an edited box's outline are drawn over a page (docs/specs/035-pdf-documents/
// editing-text.md "Typing": the caret and the selection, drawn where the laid-out characters lie, at the box's
// angle), and which character a press is nearest. A box lays out in its direction's frame: each place is turned out of
// it onto the page, then carried into view space by the page's matrix. Pure: numbers only.
import {
  BoxLayout,
  outOfFrame,
  intoFrame,
  PageView,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_DESCENT_EM,
  type PageMatrix,
  type PagePoint,
  type TextBox,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';

const toView = (matrix: PageMatrix, angle: number, x: number, y: number): PagePoint =>
  PageView.toView(matrix, outOfFrame({ x, y }, angle));

/** The caret before character `index`, as a line from its foot to its head in view space. */
export function caretLine(
  matrix: PageMatrix,
  { layout }: TextBoxLaidOut,
  index: number,
): readonly [PagePoint, PagePoint] {
  const { x, baseline, size } = BoxLayout.caretOf(layout, index);
  return [
    toView(matrix, layout.angle, x, baseline - PDF_TEXT_DESCENT_EM * size),
    toView(matrix, layout.angle, x, baseline + PDF_TEXT_ASCENT_EM * size),
  ];
}

/** The selection `from` to `to`, a polygon a line, in view space. */
export function selectionPolygons(
  matrix: PageMatrix,
  { layout }: TextBoxLaidOut,
  text: string,
  from: number,
  to: number,
): readonly (readonly PagePoint[])[] {
  return BoxLayout.selection(layout, text, from, to).map(([left, right, bottom, top]) =>
    [
      [left, bottom],
      [right, bottom],
      [right, top],
      [left, top],
    ].map(([x, y]) => toView(matrix, layout.angle, x!, y!)),
  );
}

/** A box typed in, as a box to outline: its corners where its lines now lie. */
export function laidOutBox(box: TextBox, { layout, shape }: TextBoxLaidOut): TextBox {
  const { left, right, bottom, top } = BoxLayout.bounds(layout, shape);
  const corner = (x: number, y: number) => outOfFrame({ x, y }, layout.angle);
  return {
    ...box,
    corners: [corner(left, bottom), corner(right, bottom), corner(right, top), corner(left, top)],
  };
}

/** The character a place in view space is nearest; the box's end where the page cannot be reached from it. */
export function indexAtView(
  matrix: PageMatrix,
  { layout }: TextBoxLaidOut,
  text: string,
  view: PagePoint,
): number {
  const page = PageView.toPage(matrix, view);
  return page ? BoxLayout.indexAt(layout, text, intoFrame(page, layout.angle)) : text.length;
}

/** What a press selects at a place in view space: a caret, a word at a double press, the box at a triple. */
export function pressedSelection(
  matrix: PageMatrix,
  laid: TextBoxLaidOut,
  text: string,
  view: PagePoint,
  clicks: number,
): { start: number; end: number; backward: false } {
  const at = indexAtView(matrix, laid, text, view);
  if (clicks === 2) {
    const [start, end] = wordAround(text, at);
    return { start, end, backward: false };
  }
  if (clicks >= 3) return { start: 0, end: text.length, backward: false };
  return { start: at, end: at, backward: false };
}

/** The word around `index`: its run of letters and digits, or the one character there when it is none. */
export function wordAround(text: string, index: number): readonly [number, number] {
  const word = /[\p{L}\p{N}_'’-]/u;
  let start = Math.min(index, text.length);
  let end = start;
  while (start > 0 && word.test(text[start - 1]!)) start -= 1;
  while (end < text.length && word.test(text[end]!)) end += 1;
  return start === end ? [index, Math.min(index + 1, text.length)] : [start, end];
}

/** Where `next` differs from `before`: the characters replaced, and what replaced them. */
export function changeOf(
  before: string,
  next: string,
): { from: number; to: number; typed: string } {
  let from = 0;
  while (from < before.length && from < next.length && before[from] === next[from]) from += 1;
  let tail = 0;
  while (
    tail < before.length - from &&
    tail < next.length - from &&
    before[before.length - 1 - tail] === next[next.length - 1 - tail]
  )
    tail += 1;
  return { from, to: before.length - tail, typed: next.slice(from, next.length - tail) };
}

/** Where ↑ ↓ Home End take the caret from `focus`, along the box's lines as drawn; null for any other key. */
export function caretKeyTo(
  { layout }: TextBoxLaidOut,
  text: string,
  key: string,
  focus: number,
): number | null {
  if (key === 'ArrowUp' || key === 'ArrowDown')
    return BoxLayout.vertical(layout, text, focus, key === 'ArrowUp' ? -1 : 1);
  if (key === 'Home') return BoxLayout.lineEdges(layout, text, focus)[0];
  if (key === 'End') return BoxLayout.lineEdges(layout, text, focus)[1];
  return null;
}
