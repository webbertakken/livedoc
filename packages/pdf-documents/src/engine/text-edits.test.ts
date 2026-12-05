import { beforeAll, describe, expect, it } from 'vitest';
import { BoxText } from '../box-text';
import type { PageBitmap, TextBoxEdit } from '../engine-contract';
import { PageView } from '../page-view';
import { columnsPdf, FIXTURE_LINE, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// editing-text.md "Typing": a box typed in is laid out against its fragments' own fonts and drawn by the engine, its
// fragments taken out of the engine's copy of the page; the stored file is never touched by drawing.

let reader: PdfReader;

beforeAll(async () => {
  reader = new PdfReader(await startReader(readerWasm()));
});

const edited = (
  lines: readonly (readonly number[])[],
  text: string,
  look: number,
): TextBoxEdit => ({
  page: 0,
  lines,
  text: BoxText.of([{ text, look }]),
});

/** How many pixels differ between two pictures of one page, inside and outside a rectangle of view points. */
function differences(
  before: PageBitmap,
  after: PageBitmap,
  [left, top, right, bottom]: readonly [number, number, number, number],
): { inside: number; outside: number } {
  let inside = 0;
  let outside = 0;
  for (let y = 0; y < before.height; y += 1)
    for (let x = 0; x < before.width; x += 1) {
      const at = (y * before.width + x) * 4;
      if ([0, 1, 2].every((n) => before.rgba[at + n] === after.rgba[at + n])) continue;
      if (x >= left && x <= right && y >= top && y <= bottom) inside += 1;
      else outside += 1;
    }
  return { inside, outside };
}

describe('a text box typed in', () => {
  it('is laid out in its fragment’s font and drawn in its place, nothing else of the page changed', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    expect(box.text).toBe(FIXTURE_LINE);
    const before = reader.drawPage(0, 1)!;
    const [laid] = reader.showTextEdits([edited(box.lines, 'Hello there', box.fragments[0]!)]);
    expect(laid!.missing).toBe(0);
    expect(laid!.layout.lines).toHaveLength(1);
    const line = laid!.layout.lines[0]!;
    // Helvetica's own advances at 12 points: 'H' is 0.722 of an em.
    expect(line.x[1]! - line.x[0]!).toBeCloseTo(0.722 * 12, 2);
    const after = reader.drawPage(0, 1)!;
    const corners = box.corners.map((corner) => PageView.toView(after.toView, corner));
    const xs = corners.map((point) => point.x);
    const ys = corners.map((point) => point.y);
    const changed = differences(before, after, [
      Math.min(...xs) - 2,
      Math.min(...ys) - 2,
      Math.max(...xs) + 2,
      Math.max(...ys) + 2,
    ]);
    expect(changed.inside).toBeGreaterThan(50);
    expect(changed.outside).toBe(0);
    // The file is as it was: its text reads as before, and no edit draws it as stored.
    expect(reader.pageTextBoxes(0)!.boxes[0]!.text).toBe(FIXTURE_LINE);
    reader.showTextEdits([]);
    expect(differences(before, reader.drawPage(0, 1)!, [0, 0, 0, 0]).outside).toBe(0);
    reader.close();
  });

  it('reflows within the box’s width, each line a leading below the last', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const [laid] = reader.showTextEdits([
      edited(box.lines, `${FIXTURE_LINE} ${FIXTURE_LINE}`, box.fragments[0]!),
    ]);
    const { lines } = laid!.layout;
    expect(lines).toHaveLength(2);
    expect(lines[0]!.baseline - lines[1]!.baseline).toBeCloseTo(12 * 1.2, 3);
    expect(lines[0]!.x.at(-1)! - lines[0]!.x[0]!).toBeLessThanOrEqual(laid!.shape.width + 4);
    reader.close();
  });

  it('lays a box’s own words out again on the lines they were read from', async () => {
    reader.open(await columnsPdf());
    const box = reader.pageTextBoxes(0)!.boxes[1]!;
    const [laid] = reader.showTextEdits([{ page: 0, lines: box.lines, text: box.runs }]);
    const starts = laid!.layout.lines.map((line) => box.text.slice(line.start, line.start + 19));
    expect(starts).toEqual(
      box.lines.map((_, at) => `Left column line ${at + 1}`.padEnd(19).slice(0, 19)),
    );
    expect(laid!.shape.align).toBe('left');
    reader.close();
  });

  it('counts a character the font has no glyph for, and never draws it', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const [laid] = reader.showTextEdits([edited(box.lines, 'aΩb', box.fragments[0]!)]);
    expect(laid!.missing).toBe(1);
    const { x } = laid!.layout.lines[0]!;
    expect(x[2]).toBe(x[1]);
    reader.close();
  });

  it('lays a box out for the caret without drawing it', async () => {
    reader.open(await textPdf(1));
    const box = reader.pageTextBoxes(0)!.boxes[0]!;
    const before = reader.drawPage(0, 1)!;
    const laid = reader.layTextBox({ page: 0, lines: box.lines, text: box.runs });
    expect(laid!.layout.lines).toHaveLength(1);
    expect(differences(before, reader.drawPage(0, 1)!, [0, 0, 0, 0]).outside).toBe(0);
    expect(reader.layTextBox(edited([[99]], 'x', 99))).toBeNull();
    reader.close();
  });

  it('answers null for a box whose fragments are not on the page', async () => {
    reader.open(await textPdf(1));
    expect(reader.showTextEdits([edited([[99]], 'x', 99)])).toEqual([null]);
    reader.close();
  });

  it('is logged by the engine, and forgotten when another file opens', async () => {
    const logs: string[] = [];
    const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logs.push(line) });
    await engine.open(await textPdf(1));
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    const plain = (await engine.drawPage(0, 1))!;
    await engine.showTextEdits([
      edited(box.lines, 'Hello', box.fragments[0]!),
      edited([[99]], 'x', 99),
    ]);
    expect(logs).toContain('[pdf] text-edits count=2 gone=1 missing=0');
    const typed = (await engine.drawPage(0, 1))!;
    expect(differences(plain, typed, [0, 0, 0, 0]).outside).toBeGreaterThan(0);
    await engine.open(await textPdf(1));
    expect(differences(plain, (await engine.drawPage(0, 1))!, [0, 0, 0, 0]).outside).toBe(0);
    await engine.close();
  });
});
