// docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": A box of the file's own. A copy is an added box in
// the LiveDoc font nearest the file's, its words in the size, colour, weight and slant the page draws them in, the box
// standing where and as it stood.
import { beforeAll, describe, expect, it } from 'vitest';
import { AddedTextBox } from '../added-text-box';
import { BoxText } from '../box-text';
import type { PdfEngine, TextBoxEdit } from '../engine-contract';
import type { TextBox } from '../text-boxes';
import {
  FIXTURE_LINE,
  markFaceFiles,
  rawPdf,
  readerWasm,
  stream,
  textPdf,
  WHOLE_FONT_TEXT,
  wholeFontPdf,
} from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles, log: () => {} });
});

const editOf = (box: TextBox, over: Partial<TextBoxEdit> = {}): TextBoxEdit => ({
  page: 0,
  lines: box.lines,
  text: box.runs,
  ...over,
});

/** The file opened, and its first page's boxes. */
async function boxesOf(bytes: Uint8Array<ArrayBuffer>): Promise<readonly TextBox[]> {
  const opened = await engine.open(bytes);
  if (!opened.ok) throw new Error('the fixture did not open');
  return (await engine.pageTextBoxes(0))!.boxes;
}

/** A page of `content`, drawn in Helvetica (F1), Times bold (F2), a font of no known name with a serif (F3), and
 *  Helvetica set narrow (F4). */
const drawn = (content: string): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 9 0 R >> >> /Contents 4 0 R >>',
    stream('', content),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>',
    `<< /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Unheard /FirstChar 32 /LastChar 122 /Widths [${Array.from({ length: 91 }, (_, at) => 480 + at).join(' ')}] /FontDescriptor 8 0 R >>`,
    '<< /Type /FontDescriptor /FontName /ABCDEF+Unheard /Flags 34 /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontBBox [0 -200 1000 800] >>',
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Narrow /FirstChar 32 /LastChar 122 /Widths [${Array.from({ length: 91 }, () => 300).join(' ')}] >>`,
  ]);

describe('a copy of a text box of the file’s own', () => {
  it('is an added box in the nearest LiveDoc font, where the box stood', async () => {
    const [box] = await boxesOf(await textPdf(1));
    const { box: copied, font } = (await engine.copyTextBox(editOf(box!)))!;
    expect(font).toBe('Arimo');
    expect(copied.entry).toMatchObject({ font: 'Arimo', size: 12, runs: [{ text: FIXTURE_LINE }] });
    expect(copied.entry.format).toBeUndefined();
    // Arimo is as wide as Helvetica: laid out as added, its line starts and ends where the file's did.
    const own = (await engine.layTextBox(editOf(box!)))!.layout.lines[0]!;
    const set = (await engine.layTextBox(AddedTextBox.edit(0, copied.entry)))!.layout.lines;
    expect(set).toHaveLength(1);
    expect(set[0]!.baseline).toBeCloseTo(own.baseline, 3);
    expect(set[0]!.x[0]).toBeCloseTo(own.x[0]!, 3);
    expect(set[0]!.x.at(-1)).toBeCloseTo(own.x.at(-1)!, 0);
    // The box around it holds its line.
    const [left, bottom, right, top] = copied.bounds;
    expect(left).toBeCloseTo(own.x[0]!, 0);
    expect(right).toBeGreaterThanOrEqual(own.x.at(-1)! - 1);
    expect(bottom).toBeLessThan(own.baseline);
    expect(top).toBeGreaterThan(own.baseline);
  });

  it('keeps each run’s size, colour, weight and family over the box’s own', async () => {
    const [box] = await boxesOf(
      drawn(
        'BT /F1 12 Tf 72 700 Td (Most of the words are plain, ) Tj 1 0 0 rg /F2 16 Tf (Red) Tj ET',
      ),
    );
    const { box: copied } = (await engine.copyTextBox(editOf(box!)))!;
    expect(copied.entry).toMatchObject({ font: 'Arimo', size: 12 });
    expect(copied.entry.runs).toEqual([
      { text: 'Most of the words are plain, ' },
      { text: 'Red', format: { size: 16, colour: '#ff0000', bold: true, font: 'Tinos' } },
    ]);
  });

  it('is set in a serif for a font it does not know that has one', async () => {
    const [box] = await boxesOf(drawn('BT /F3 12 Tf 72 700 Td (Unheard of) Tj ET'));
    const { box: copied, font } = (await engine.copyTextBox(editOf(box!)))!;
    expect(copied.entry.font).toBe('Tinos');
    expect(font).toBe('Tinos');
  });

  it('says no change of font for a family LiveDoc serves', async () => {
    const boxes = await boxesOf(await wholeFontPdf());
    const box = boxes.find(({ text }) => text.includes(WHOLE_FONT_TEXT))!;
    const { box: copied, font } = (await engine.copyTextBox(editOf(box)))!;
    expect(copied.entry.font).toBe('Lora');
    expect(font).toBeNull();
  });

  it('stays one line where the font it takes sets it longer', async () => {
    const [box] = await boxesOf(drawn('BT /F4 12 Tf 72 700 Td (Several narrow words) Tj ET'));
    const width = box!.corners[1].x - box!.corners[0].x;
    const { box: copied } = (await engine.copyTextBox(editOf(box!)))!;
    expect(copied.entry.width).toBeGreaterThan(width * 1.2);
    expect(copied.entry.at[0]).toBeCloseTo(box!.corners[0].x, 0);
    const set = (await engine.layTextBox(AddedTextBox.edit(0, copied.entry)))!;
    expect(set.layout.lines).toHaveLength(1);
  });

  it('reads the way the box does, from where it starts, its lines as far apart', async () => {
    // Two lines, 20 points apart, reading up the page from 300, 200.
    const [box] = await boxesOf(
      drawn(
        'BT /F1 12 Tf 0 1 -1 0 300 200 Tm (A first line of words) Tj 0 -20 Td (and one under it) Tj ET',
      ),
    );
    expect(box!.angle).toBe(90);
    const own = (await engine.layTextBox(editOf(box!)))!;
    const { box: copied } = (await engine.copyTextBox(editOf(box!)))!;
    expect(copied.entry.format).toEqual({
      turn: 90,
      lineSpacing: expect.closeTo(20 / 14.4, 3),
    });
    const set = (await engine.layTextBox(AddedTextBox.edit(0, copied.entry)))!;
    expect(set.layout.angle).toBe(90);
    expect(set.layout.lines).toHaveLength(2);
    set.layout.lines.forEach((line, at) => {
      const was = own.layout.lines[at]!;
      expect(line.baseline).toBeCloseTo(was.baseline, 1);
      expect(line.x[0]).toBeCloseTo(was.x[0]!, 0);
    });
  });

  it('is the box as it was typed in, formatted and placed here', async () => {
    const [box] = await boxesOf(await textPdf(1));
    const look = box!.fragments[0]!;
    const { box: copied } = (await engine.copyTextBox(
      editOf(box!, {
        text: BoxText.of([
          { text: 'Typed ', look },
          { text: 'over', look, format: { colour: '#0000ff', underline: true, size: 20 } },
        ]),
        format: { moveX: 30, moveY: -40, width: 200, align: 'right' },
      }),
    ))!;
    expect(copied.entry.runs).toEqual([
      { text: 'Typed ' },
      { text: 'over', format: { colour: '#0000ff', underline: true, size: 20 } },
    ]);
    expect(copied.entry).toMatchObject({ width: 200, format: { align: 'right' } });
    const { shape } = (await engine.layTextBox(editOf(box!)))!;
    expect(copied.entry.at[0]).toBeCloseTo(shape.left + 30, 3);
    expect(copied.entry.at[1]).toBeCloseTo(shape.firstBaseline - 40, 3);
  });

  it('is none for a box that is not there', async () => {
    const [box] = await boxesOf(await textPdf(1));
    expect(await engine.copyTextBox(editOf(box!, { lines: [[999]] }))).toBeNull();
    expect(await engine.copyTextBox(editOf(box!, { page: 9 }))).toBeNull();
  });
});
