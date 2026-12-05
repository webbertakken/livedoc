// docs/specs/035-pdf-documents/marks.md "On a page the file turns", "In the file": a mark made on a page the file turns
// stands at the page's turn, is written with `Rotate` and its appearance turned, read back standing so, and drawn
// upright on the page as it reads.
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageBitmap, PageInfo, PdfEngine, PdfOpened } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark, type Box } from '../mark';
import { MarkTurn } from '../mark-turn';
import { PageReading } from '../page-reading';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { markFaceFiles, readerWasm, rotatedPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
let pages: readonly PageInfo[];

const opened = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
  pages = opened(await engine.open(rotatedPdf()));
});

const at = Date.UTC(2026, 11, 5);
const PAGE: Box = [0, 0, 612, 792];
const base = (page: PageInfo, id: string) => ({
  id,
  page: page.name,
  colour: '#188038',
  opacity: 1,
  author: 'Ada',
  createdAt: at,
});

/** The bounds of what is inked on a drawn page, in its pixels from the top left; null for a blank page. */
function inked(drawn: PageBitmap): Box | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = 0; y < drawn.height; y += 1)
    for (let x = 0; x < drawn.width; x += 1) {
      const at = (y * drawn.width + x) * 4;
      if (drawn.rgba[at + 1]! > 80 && drawn.rgba[at]! < 60) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  return left === Infinity ? null : [left, top, right, bottom];
}

/** The rotated fixture baked with `marks` on it, opened again. */
async function bakedWith(marks: readonly Mark[], pictures?: ReadonlyMap<string, Uint8Array>) {
  opened(await engine.open(rotatedPdf()));
  const doc = PdfLiveChanges.load();
  const made = PdfChangeset.apply(
    doc,
    marks.map((mark) => PdfChange.addMark(mark)),
  );
  if (!made.ok) throw new Error(made.refusal);
  const result = await engine.bake(PdfLiveChanges.encode(doc), pictures);
  if (!result.ok) throw new Error(result.refusal);
  opened(await engine.open(result.bytes));
}

// The fixture's pages turn 90, 180, 270 and 0; its fifth, 45, reads as none.
const TURNED = [0, 1, 2, 3] as const;

// A Pinned file is read back as one only where LiveDoc's entry names the key of the bytes it embeds: their SHA-256.
const PINNED_KEY = createHash('sha256').update('notes').digest('hex');

describe('a mark made on a page the file turns', () => {
  it.each(TURNED)('stands at the page’s turn, read back so: page %i', async (index) => {
    const page = pages[index]!;
    const reading = PageReading.of(PAGE, page.rotation);
    // As the page reads: a box near its top left, wide.
    const [, , , readTop] = PageReading.box(reading);
    const asRead = (left: number, high: number, wide: number): Box => {
      const [readLeft] = PageReading.box(reading);
      return [readLeft + left, readTop - 60 - high, readLeft + left + wide, readTop - 60];
    };
    const marks = [
      Mark.stamp({
        ...base(page, 'stamp'),
        ...PageReading.placed(reading, asRead(40, 40, 160)),
        stamp: 'approved',
        lines: ['APPROVED'],
      })!,
      Mark.text({
        ...base(page, 'text'),
        ...PageReading.placed(reading, asRead(240, 60, 160)),
        words: 'Upright',
        size: 14,
      })!,
      (() => {
        const placed = PageReading.placed(reading, asRead(240, 160, 120));
        const tip = PageReading.toPage(reading, { x: asRead(40, 0, 0)[0], y: readTop - 300 });
        return Mark.callout({
          ...base(page, 'callout'),
          ...placed,
          words: 'Look here',
          size: 12,
          callout: MarkTurn.calloutLine(tip, placed.rect, placed.turn),
        })!;
      })(),
      Mark.shape('rectangle', {
        ...base(page, 'rectangle'),
        ...PageReading.placed(reading, asRead(40, 40, 200)),
        width: 2,
      })!,
      Mark.note({ ...base(page, 'note'), ...PageReading.placed(reading, asRead(40, 24, 24)) })!,
      Mark.insert({
        ...base(page, 'insert'),
        ...PageReading.placed(reading, asRead(100, 12, 6)),
        text: 'word',
      })!,
      Mark.pinned({
        ...base(page, 'pinned'),
        ...PageReading.placed(reading, asRead(160, 24, 24)),
        file: { key: PINNED_KEY as never, name: 'notes.txt', size: 5, type: 'text/plain' },
      })!,
    ].map((mark) => ({ ...mark, rect: mark.rect.map((n) => n + 0) as unknown as Box }));
    marks.forEach((mark) => expect(mark.turn).toBe(page.rotation || undefined));
    await bakedWith(marks, new Map([[PINNED_KEY, new TextEncoder().encode('notes')]]));
    const read = await engine.fileMarks(index);
    for (const mark of marks) {
      const back = read.find((each) => each.id === mark.id)!.mark as Mark & {
        rect: Box;
        turn?: number;
      };
      expect(back.turn).toBe(page.rotation || undefined);
      mark.rect.forEach((n, at) => expect(back.rect[at]).toBeCloseTo(n, 1));
      if (mark.kind === 'callout')
        mark.callout.forEach((n, at) =>
          expect((back as typeof mark).callout[at]).toBeCloseTo(n, 1),
        );
    }
  });

  it.each(TURNED)('is drawn upright as the page reads: page %i', async (index) => {
    const page = pages[index]!;
    const reading = PageReading.of(PAGE, page.rotation);
    const [readLeft, readBottom] = PageReading.box(reading);
    // A Text box much taller than its one line: its words stand at the top of the box as it reads.
    const box: Box = [readLeft + 100, readBottom + 100, readLeft + 400, readBottom + 400];
    const text = Mark.text({
      ...base(page, 'text'),
      ...PageReading.placed(reading, box),
      words: 'Upright words',
      size: 24,
    })!;
    await bakedWith([text]);
    const drawn = (await engine.drawPage(index, 1))!;
    // Drawn as the page shows: as wide and high as the page reads.
    const [, , readRight, readTop] = PageReading.box(reading);
    expect([drawn.width, drawn.height]).toEqual([
      Math.round(readRight - readLeft),
      Math.round(readTop - readBottom),
    ]);
    const [left, top, right, bottom] = inked(drawn)!;
    // One line, wide and low, at the top of the box as it shows (y runs down from the top).
    expect(right - left).toBeGreaterThan(3 * (bottom - top));
    const boxTop = drawn.height - 400;
    expect(top).toBeGreaterThanOrEqual(boxTop - 2);
    expect(bottom).toBeLessThan(boxTop + 60);
    expect(left).toBeGreaterThanOrEqual(98);
    expect(left).toBeLessThan(140);
  });
});
