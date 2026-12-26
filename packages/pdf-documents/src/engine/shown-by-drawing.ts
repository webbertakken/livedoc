// What of a page shows, told by drawing it (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row
// reads and removes"): the page is drawn with a text or a picture and without it, and one whose absence changes nothing
// is not seen, whatever hides it: its colour, its transparency, a mask, or what lies over it. Texts that do not overlap
// are left out together, so that a page is drawn a few times and not once for each; one that seems not to show is then
// drawn close by itself.
import {
  PDF_HIDDEN_CHANNEL_SLACK,
  PDF_HIDDEN_CLOSE_MAX_PIXELS,
  PDF_HIDDEN_CLOSE_PIXELS,
  PDF_HIDDEN_ALONE_FEW,
  PDF_HIDDEN_ALONE_MAX,
  PDF_HIDDEN_DRAWN_GROUPS,
  PDF_HIDDEN_DRAWN_MAX_PIXELS,
  PDF_HIDDEN_NEAR_MAX_PIXELS,
  PDF_HIDDEN_NEAR_SCALE,
  PDF_HIDDEN_TEXT_POINTS,
} from '../limits';
import type { Box } from '../mark';
import { shownBox } from './page-boxes-read';
import type { ReaderFile } from './reader-file';

/** An object and where on the page it may show. */
export type Placed = { readonly object: number; readonly box: Box };

/** The colour a page is drawn on, as the reader takes it: white paper, or one no content is likely to be drawn in. */
export const PAPER = 0xffffffff;
export const NO_PAPER = 0xff7a31c4;

/** The side, in pixels, of the squares by which overlap is told. */
const CELL_PIXELS = 4;
const BYTES = 4;
const NO_FLAGS = 0;
// FPDFBitmap_BGRx.
const BITMAP_FORMAT = 3;

/** A part of the page as drawn, and its size. */
type Picture = { readonly pixels: Uint8Array; readonly width: number; readonly height: number };

/** Two pictures of one part of the page, as points of the page find them. */
export class Difference {
  readonly #one: Picture;
  readonly #other: Picture;
  readonly #box: Box;
  readonly #scale: number;

  constructor(one: Picture, other: Picture, box: Box, scale: number) {
    this.#one = one;
    this.#other = other;
    this.#box = box;
    this.#scale = scale;
  }

  /** The pixels of `box`, a row at a time: where each starts and ends. */
  *#rows([l, b, r, t]: Box): Generator<readonly [number, number]> {
    const { width, height } = this.#one;
    const from = Math.max(0, Math.floor((l - this.#box[0]) * this.#scale));
    const to = Math.min(width, Math.ceil((r - this.#box[0]) * this.#scale));
    const top = Math.max(0, Math.floor((this.#box[3] - t) * this.#scale));
    const bottom = Math.min(height, Math.ceil((this.#box[3] - b) * this.#scale));
    for (let y = top; y < bottom; y += 1) if (from < to) yield [y * width + from, y * width + to];
  }

  #differs(pixel: number): boolean {
    const { pixels } = this.#one;
    const other = this.#other.pixels;
    for (let at = pixel * BYTES; at < (pixel + 1) * BYTES; at += 1)
      if (Math.abs(pixels[at]! - other[at]!) > PDF_HIDDEN_CHANNEL_SLACK) return true;
    return false;
  }

  /** Whether the two differ, more than an eye tells, anywhere in `box`. */
  within(box: Box): boolean {
    for (const [from, to] of this.#rows(box))
      for (let pixel = from; pixel < to; pixel += 1) if (this.#differs(pixel)) return true;
    return false;
  }

  /** Those of `boxes` in which the two differ nowhere that is in no other of them. */
  alikeWhereAlone(boxes: readonly Box[]): boolean[] {
    const held = new Uint8Array(this.#one.width * this.#one.height);
    for (const box of boxes)
      for (const [from, to] of this.#rows(box))
        for (let pixel = from; pixel < to; pixel += 1) held[pixel] = Math.min(2, held[pixel]! + 1);
    return boxes.map((box) => {
      for (const [from, to] of this.#rows(box))
        for (let pixel = from; pixel < to; pixel += 1)
          if (held[pixel] === 1 && this.#differs(pixel)) return false;
      return true;
    });
  }
}

/** A loaded page, drawn with some of its objects left out. */
export class DrawnPage {
  readonly #file: ReaderFile;
  readonly #page: number;
  /** What the page shows of itself, in its own points. */
  readonly #shown: Box;
  readonly #ground: number;

  constructor(file: ReaderFile, page: number, shown: Box, ground: number) {
    this.#file = file;
    this.#page = page;
    this.#shown = shown;
    this.#ground = ground;
    // Drawn as it lies: the file is the search's own copy.
    file.p.FPDFPage_SetRotation(page, 0);
  }

  /** What `box` of the page shows, at `scale` pixels a point. */
  #draw([l, b, r, t]: Box, scale: number, ground = this.#ground): Picture {
    const { p, runtime } = this.#file;
    const width = Math.max(1, Math.ceil((r - l) * scale));
    const height = Math.max(1, Math.ceil((t - b) * scale));
    const bitmap = p.FPDFBitmap_CreateEx(width, height, BITMAP_FORMAT, 0, 0);
    if (!bitmap) throw new Error('the reader made no bitmap');
    try {
      p.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, ground);
      const [left, bottom, right, top] = this.#shown;
      p.FPDF_RenderPageBitmap(
        bitmap,
        this.#page,
        Math.round((left - l) * scale),
        Math.round((t - top) * scale),
        Math.round((right - left) * scale),
        Math.round((top - bottom) * scale),
        0,
        NO_FLAGS,
      );
      const buffer = p.FPDFBitmap_GetBuffer(bitmap);
      const pixels = runtime.HEAPU8.slice(buffer, buffer + width * height * BYTES);
      return { pixels, width, height };
    } finally {
      p.FPDFBitmap_Destroy(bitmap);
    }
  }

  /** The whole page, at `scale` pixels a point. */
  picture(scale: number): Picture {
    return this.#draw(this.#shown, scale);
  }

  #without<T>(objects: Iterable<number>, draw: () => T): T {
    const { p } = this.#file;
    const left = [...objects];
    for (const object of left) p.FPDFPageObj_SetIsActive(object, false);
    try {
      return draw();
    } finally {
      for (const object of left) p.FPDFPageObj_SetIsActive(object, true);
    }
  }

  /** The scale at which a box is looked at closely. */
  #close([l, b, r, t]: Box): number {
    // Less than the least size a text may have is looked at no closer than that.
    const width = Math.max(r - l, PDF_HIDDEN_TEXT_POINTS);
    const height = Math.max(t - b, PDF_HIDDEN_TEXT_POINTS);
    return Math.min(
      Math.max(1, PDF_HIDDEN_CLOSE_PIXELS / Math.min(width, height)),
      Math.sqrt(PDF_HIDDEN_CLOSE_MAX_PIXELS / (width * height)),
    );
  }

  /** A box of the page drawn close, and drawn again without an object and those already `gone`. */
  difference({ object, box }: Placed, gone: Iterable<number> = []): Difference {
    const scale = this.#close(box);
    const whole = this.#draw(box, scale);
    const bare = this.#without([...gone, object], () => this.#draw(box, scale));
    return new Difference(whole, bare, box, scale);
  }

  /** An object drawn close with no other of `all`, on a ground it stands out from, and that ground by itself. */
  alone({ object, box }: Placed, all: readonly number[]): Difference {
    const scale = this.#close(box);
    return this.#without(
      all.filter((each) => each !== object),
      () =>
        new Difference(
          this.#draw(box, scale, NO_PAPER),
          this.#without([object], () => this.#draw(box, scale, NO_PAPER)),
          box,
          scale,
        ),
    );
  }

  /** Those of `placed` that change nothing at `scale`, all of them and of `gone` left out, and those not told. */
  #seeming(
    placed: readonly Placed[],
    scale: number,
    gone: Set<number>,
  ): { unseen: Placed[]; rest: Placed[] } {
    const { groups, rest } = apart(placed, this.#shown, scale);
    const whole = this.#draw(this.#shown, scale);
    const unseen: Placed[] = [];
    for (const group of groups) {
      const left = [...gone, ...group.map(({ object }) => object)];
      const bare = this.#without(left, () => this.#draw(this.#shown, scale));
      const difference = new Difference(whole, bare, this.#shown, scale);
      const own = group.filter(({ box }) => !difference.within(box));
      unseen.push(...own);
      for (const { object } of own) gone.add(object);
    }
    return { unseen, rest };
  }

  /**
   * Those of `placed`, in the order they are drawn, whose absence changes nothing of the page, all of them left out
   * at once: of two that hide each other one stays. Null where there are too many to look at each.
   */
  unseen(placed: readonly Placed[]): Set<number> | null {
    if (placed.length === 0) return new Set();
    const [l, b, r, t] = this.#shown;
    const fit = (most: number) => Math.sqrt(most / ((r - l) * (t - b)));
    const far = Math.min(1, fit(PDF_HIDDEN_DRAWN_MAX_PIXELS));
    // Without any of them: where the page differs in a box that is its alone, that one shows. Most do.
    const bare = this.#without(
      placed.map(({ object }) => object),
      () => this.picture(far),
    );
    const alike = new Difference(this.picture(far), bare, this.#shown, far).alikeWhereAlone(
      placed.map(({ box }) => box),
    );
    let asked = placed.filter((_, at) => alike[at]);
    const gone = new Set<number>();
    if (asked.length > PDF_HIDDEN_ALONE_FEW) {
      // Many are looked at together once more, nearer; one still small there is looked at alone.
      const scale = Math.min(PDF_HIDDEN_NEAR_SCALE, fit(PDF_HIDDEN_NEAR_MAX_PIXELS));
      const near = this.#seeming(asked, scale, new Set());
      const isSmall = ({ box: [left, bottom, right, top] }: Placed) =>
        Math.min(right - left, top - bottom) * scale < PDF_HIDDEN_CLOSE_PIXELS;
      for (const { object } of near.unseen.filter((each) => !isSmall(each))) gone.add(object);
      asked = [...near.unseen.filter(isSmall), ...near.rest];
    }
    if (asked.length > PDF_HIDDEN_ALONE_MAX) return null;
    for (const each of asked)
      if (!this.difference(each, gone).within(each.box)) gone.add(each.object);
    return gone;
  }
}

/** `placed` in groups in which no two overlap, and those past the last group. */
function apart(
  placed: readonly Placed[],
  [left, bottom, right, top]: Box,
  scale: number,
): { groups: Placed[][]; rest: Placed[] } {
  const cell = (points: number) => Math.floor((points * scale) / CELL_PIXELS);
  const across = cell(right - left) + 1;
  const down = cell(top - bottom) + 1;
  const groups: { members: Placed[]; taken: Uint8Array }[] = [];
  const rest: Placed[] = [];
  for (const each of placed) {
    const [l, b, r, t] = each.box;
    const from = Math.max(0, cell(l - left));
    const to = Math.min(across - 1, cell(r - left));
    const rows: number[] = [];
    for (let y = Math.max(0, cell(top - t)); y <= Math.min(down - 1, cell(top - b)); y += 1)
      rows.push(y * across);
    const isFree = ({ taken }: { taken: Uint8Array }) =>
      rows.every((row) => {
        for (let at = row + from; at <= row + to; at += 1) if (taken[at]) return false;
        return true;
      });
    let group = groups.find(isFree);
    if (!group) {
      if (groups.length >= PDF_HIDDEN_DRAWN_GROUPS) {
        rest.push(each);
        continue;
      }
      group = { members: [], taken: new Uint8Array(across * down) };
      groups.push(group);
    }
    group.members.push(each);
    for (const row of rows) group.taken.fill(1, row + from, row + to + 1);
  }
  return { groups: groups.map(({ members }) => members), rest };
}

/** Whether two loaded pages show the same, a pixel a point. */
export function areAlike(
  file: ReaderFile,
  page: number,
  other: ReaderFile,
  otherPage: number,
): boolean {
  const shown = shownBox(file, page);
  if (!shown) return false;
  const scale = Math.min(
    1,
    Math.sqrt(PDF_HIDDEN_DRAWN_MAX_PIXELS / ((shown[2] - shown[0]) * (shown[3] - shown[1]))),
  );
  const [one, two] = [
    new DrawnPage(file, page, shown, PAPER),
    new DrawnPage(other, otherPage, shown, PAPER),
  ].map((each) => each.picture(scale)) as [Picture, Picture];
  return !new Difference(one, two, shown, scale).within(shown);
}
