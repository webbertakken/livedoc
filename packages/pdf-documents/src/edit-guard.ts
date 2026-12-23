// The guards a rewrite runs on each page it regenerates (docs/specs/035-pdf-documents/editing-text.md "Guards"): the
// page as the engine draws it with its edits, before its regeneration, and as written, after, may differ only within
// the edited boxes' new lines; every object is drawn in the colours it had (object-colours.ts); and the written page
// reads back every character each box draws. Pure: pictures, page text and numbers.
import type { PageBitmap, PagePoint } from './engine-contract';
import { PageText } from './page-text';
import { PageView } from './page-view';
import { outOfFrame } from './text-fragment';

/** (default) The guard's pictures, in pixels a point: 72 per inch. Safe range 0.5 to 2. */
export const PDF_EDIT_GUARD_SCALE = 1;
/** (default) How far a colour channel may differ, of 255, before a pixel differs: anti-aliasing. Safe range 8 to 64. */
export const PDF_EDIT_GUARD_CHANNEL_DELTA = 24;
/** (default) How far past the new lines' bounds is left uncompared, in pixels. Safe range 1 to 4. */
export const PDF_EDIT_GUARD_MARGIN_PX = 2;
/**
 * (default) The share of a page's pixels that may differ outside the new lines: about 5 of a letter page's, where a lost
 * page number is tens. Safe range 0 to 0.0001.
 */
export const PDF_EDIT_GUARD_TOLERANCE = 0.00001;

/** A box's new lines: their bounds in the frame of its angle, in page space. */
export type GuardedBounds = {
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
  readonly angle: number;
};

/** A box as written: its new lines' bounds, and the characters it draws. */
export type GuardedBox = GuardedBounds & { readonly text: string };

/** Which guard failed, and the share of pixels differing (0 for the colours and a read back). */
export type GuardFailure = {
  readonly reason: 'pixels' | 'colours' | 'readback';
  readonly share: number;
};

/** Whether `point` lies within the convex polygon `corners`, either way round. */
function within(corners: readonly PagePoint[], point: PagePoint): boolean {
  let sign = 0;
  for (let at = 0; at < corners.length; at += 1) {
    const a = corners[at]!;
    const b = corners[(at + 1) % corners.length]!;
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (cross === 0) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return true;
}

/** A box's bounds, `out` points wider each way, as its four corners on the page. */
const cornersOf = ({ left, bottom, right, top, angle }: GuardedBounds, out: number): PagePoint[] =>
  [
    [left - out, bottom - out],
    [right + out, bottom - out],
    [right + out, top + out],
    [left - out, top + out],
  ].map(([x, y]) => outOfFrame({ x: x!, y: y! }, angle));

/** Which pixels of a picture the boxes' new lines cover, the margin included. */
function maskOf(picture: PageBitmap, boxes: readonly GuardedBounds[]): Uint8Array {
  const mask = new Uint8Array(picture.width * picture.height);
  const [a, b] = picture.toView;
  const perPoint = Math.hypot(a, b) || 1;
  for (const box of boxes) {
    const corners = cornersOf(box, PDF_EDIT_GUARD_MARGIN_PX / perPoint).map((corner) =>
      PageView.toView(picture.toView, corner),
    );
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    const fromX = Math.max(0, Math.floor(Math.min(...xs)));
    const toX = Math.min(picture.width - 1, Math.ceil(Math.max(...xs)));
    const fromY = Math.max(0, Math.floor(Math.min(...ys)));
    const toY = Math.min(picture.height - 1, Math.ceil(Math.max(...ys)));
    for (let y = fromY; y <= toY; y += 1)
      for (let x = fromX; x <= toX; x += 1)
        if (within(corners, { x: x + 0.5, y: y + 0.5 })) mask[y * picture.width + x] = 1;
  }
  return mask;
}

/** A text's characters but whitespace, each in its compatibility form, in order. */
const charactersOf = (text: string): string[] =>
  [...text.normalize('NFKC')].filter((character) => !/\s/u.test(character)).sort();

export const PdfEditGuard = {
  /** The share of the page's pixels that differ between the two pictures outside the boxes' new lines. */
  differing: (before: PageBitmap, after: PageBitmap, boxes: readonly GuardedBounds[]): number => {
    if (before.width !== after.width || before.height !== after.height) return 1;
    const mask = maskOf(after, boxes);
    let differ = 0;
    for (let pixel = 0; pixel < mask.length; pixel += 1) {
      if (mask[pixel]) continue;
      const at = pixel * 4;
      for (let channel = 0; channel < 4; channel += 1)
        if (
          Math.abs(before.rgba[at + channel]! - after.rgba[at + channel]!) >
          PDF_EDIT_GUARD_CHANNEL_DELTA
        ) {
          differ += 1;
          break;
        }
    }
    return differ / mask.length;
  },

  /** Whether that share fails the guard. */
  fails: (share: number): boolean => share > PDF_EDIT_GUARD_TOLERANCE,

  /** Whether the written page holds, within each box's new lines, every character it draws. */
  readsBack: (text: PageText, boxes: readonly GuardedBox[]): boolean =>
    boxes.every((box) => {
      const corners = cornersOf(box, 0);
      const read: string[] = [];
      for (let at = 0; at < text.text.length;) {
        const character = String.fromCodePoint(text.text.codePointAt(at)!);
        const place = PageText.boxAt(text, at)!;
        const middle = { x: (place.left + place.right) / 2, y: (place.bottom + place.top) / 2 };
        if (within(corners, middle)) read.push(character);
        at += character.length;
      }
      const held = new Map<string, number>();
      for (const character of charactersOf(read.join('')))
        held.set(character, (held.get(character) ?? 0) + 1);
      return charactersOf(box.text).every((character) => {
        const left = held.get(character) ?? 0;
        held.set(character, left - 1);
        return left > 0;
      });
    }),
} as const;
